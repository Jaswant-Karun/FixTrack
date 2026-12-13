process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const { Team } = require("../models/Team");
const Activity = require("../models/Activity");
const Notification = require("../models/Notification");
const { AutomationRule } = require("../models/AutomationRule");
const AutomationExecution = require("../models/AutomationExecution");
const { processAutomationEvent } = require("../services/automationService");
const { evaluateSingleTicketRules } = require("../services/slaService");

let mongo;
let admin;
let adminCookie;

async function createUser(overrides = {}) {
  return User.create({
    name: overrides.name || "Automation Test User",
    email: overrides.email || `automation-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role: overrides.role || "USER",
  });
}

async function loginCookie(user) {
  const response = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password: "correct-horse-battery" });
  return response.headers["set-cookie"];
}

async function createRule(definition) {
  const response = await request(app)
    .post("/api/automations")
    .set("Cookie", adminCookie)
    .send({
      name: "Automation rule",
      description: "",
      conditions: [],
      ...definition,
    });
  return response;
}

async function createTicket(owner, overrides = {}) {
  return Ticket.create({
    title: overrides.title || "Automation test ticket",
    description: overrides.description || "A test ticket for workflow automation behavior.",
    category: overrides.category || "Network",
    priority: overrides.priority || "Medium",
    severity: overrides.severity || "SEV-3",
    createdBy: owner._id,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  admin = await createUser({ name: "Automation Admin", role: "ADMIN" });
  adminCookie = await loginCookie(admin);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("workflow automation", () => {
  it("restricts rule administration, validates rules, edits, toggles, and tests conditions without executing actions", async () => {
    const owner = await createUser();
    const ownerCookie = await loginCookie(owner);
    const team = await Team.create({ name: "Workflow Team", members: [] });
    const ruleResponse = await createRule({
      name: "Network triage",
      trigger: "category_matched",
      conditions: [{ field: "category", operator: "equals", value: "Network" }],
      actions: [{ type: "add_tag", value: "network-review" }],
    });
    const ticket = await createTicket(owner);
    const tested = await request(app)
      .post(`/api/automations/${ruleResponse.body.data.rule._id}/test`)
      .set("Cookie", adminCookie)
      .send({ ticketId: ticket._id });
    const updated = await request(app)
      .put(`/api/automations/${ruleResponse.body.data.rule._id}`)
      .set("Cookie", adminCookie)
      .send({
        name: "Updated network triage",
        trigger: "category_matched",
        conditions: [{ field: "category", operator: "equals", value: "Network" }],
        actions: [{ type: "assign_team", value: team._id.toString() }],
      });
    const disabled = await request(app)
      .patch(`/api/automations/${ruleResponse.body.data.rule._id}/enabled`)
      .set("Cookie", adminCookie)
      .send({ enabled: false });
    const forbidden = await request(app)
      .get("/api/automations")
      .set("Cookie", ownerCookie);
    const invalid = await createRule({
      name: "Unsafe action",
      trigger: "ticket_created",
      actions: [{ type: "execute_javascript", value: "return process.exit()" }],
    });

    expect(ruleResponse.status).toBe(201);
    expect(tested.status).toBe(200);
    expect(tested.body.data).toMatchObject({
      matches: true,
      conditions: [{ field: "category", expected: "Network", actual: "Network", matched: true }],
    });
    expect(await Ticket.findById(ticket._id).select("+tags")).toMatchObject({ tags: [] });
    expect(updated.status).toBe(200);
    expect(updated.body.data.rule.name).toBe("Updated network triage");
    expect(disabled.body.data.rule.enabled).toBe(false);
    expect(forbidden.status).toBe(403);
    expect(invalid.status).toBe(422);
  });

  it("processes ticket-created, category, priority, status, and SLA threshold triggers once per source event", async () => {
    const owner = await createUser();
    const ownerCookie = await loginCookie(owner);
    const triggerRules = [
      {
        name: "New ticket",
        trigger: "ticket_created",
        conditions: [{ field: "category", value: "Network" }],
        actions: [{ type: "add_tag", value: "created-event" }],
      },
      {
        name: "Network category",
        trigger: "category_matched",
        conditions: [{ field: "category", value: "Software" }],
        actions: [{ type: "add_tag", value: "category-event" }],
      },
      {
        name: "Priority transition",
        trigger: "priority_changed",
        conditions: [{ field: "priority", value: "High" }],
        actions: [{ type: "add_tag", value: "priority-event" }],
      },
      {
        name: "Status transition",
        trigger: "status_changed",
        conditions: [{ field: "status", value: "In Progress" }],
        actions: [{ type: "add_tag", value: "status-event" }],
      },
      {
        name: "SLA warning",
        trigger: "sla_threshold_reached",
        slaThreshold: "warning",
        conditions: [],
        actions: [{ type: "add_tag", value: "sla-warning-event" }],
      },
      {
        name: "SLA breach",
        trigger: "sla_threshold_reached",
        slaThreshold: "breach",
        conditions: [],
        actions: [{ type: "add_tag", value: "sla-breach-event" }],
      },
    ];
    const rules = [];
    for (const definition of triggerRules) {
      const response = await createRule(definition);
      expect(response.status).toBe(201);
      rules.push(response.body.data.rule);
    }

    const created = await request(app)
      .post("/api/tickets")
      .set("Cookie", ownerCookie)
      .send({
        title: "A ticket to test triggers",
        description: "This ticket runs created and category workflow triggers.",
        category: "Network",
      });
    const ticketId = created.body.data.ticket._id;
    await request(app)
      .put(`/api/tickets/${ticketId}`)
      .set("Cookie", ownerCookie)
      .send({ category: "Software" });
    await request(app)
      .put(`/api/tickets/${ticketId}`)
      .set("Cookie", adminCookie)
      .send({ priority: "High" });
    await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "In Progress" });

    const slaTicket = await createTicket(owner, { title: "SLA threshold ticket", priority: "Medium" });
    const policy = {
      name: "Automation test policy",
      priority: "Medium",
      firstResponseMinutes: 2,
      resolutionMinutes: 10,
      warningThresholdPercent: 50,
      businessHours: { enabled: false, timezone: "UTC" },
      escalationRules: {
        escalateOnWarning: false,
        escalateOnBreach: false,
        notifyAdmins: false,
        notifyAssignee: false,
      },
    };
    const baseTime = new Date(slaTicket.createdAt);
    await evaluateSingleTicketRules(slaTicket, policy, new Date(baseTime.getTime() + 60_000));
    await evaluateSingleTicketRules(slaTicket, policy, new Date(baseTime.getTime() + 180_000));

    const updatedTicket = await Ticket.findById(ticketId);
    const finalSlaTicket = await Ticket.findById(slaTicket._id);
    expect(created.status).toBe(201);
    expect(updatedTicket.tags).toEqual(expect.arrayContaining([
      "created-event",
      "category-event",
      "priority-event",
      "status-event",
    ]));
    expect(finalSlaTicket.tags).toEqual(expect.arrayContaining(["sla-warning-event", "sla-breach-event"]));

    const creationActivity = await Activity.findOne({ ticket: ticketId, action: "created" });
    await processAutomationEvent({
      ticket: updatedTicket,
      trigger: "ticket_created",
      eventKey: `ticket-created:${creationActivity._id}:created`,
    });
    expect(await AutomationExecution.countDocuments({
      rule: rules[0]._id,
      eventKey: `${rules[0]._id}:ticket-created:${creationActivity._id}:created`,
    })).toBe(1);
    expect(await AutomationExecution.countDocuments({ rule: rules[2]._id, status: "succeeded" })).toBe(1);
    expect(await AutomationExecution.countDocuments({ rule: rules[3]._id, status: "succeeded" })).toBe(1);
    expect(await AutomationExecution.countDocuments({ rule: rules[4]._id, status: "succeeded" })).toBe(1);
    expect(await AutomationExecution.countDocuments({ rule: rules[5]._id, status: "succeeded" })).toBe(1);
  });

  it("executes every supported action, logs outcomes, and deduplicates replayed events", async () => {
    const owner = await createUser();
    const ownerCookie = await loginCookie(owner);
    const teamAgent = await createUser({ role: "AGENT", name: "Automation Team Agent" });
    const team = await Team.create({ name: "Automation Assignment Team", members: [teamAgent._id] });
    const ruleResponse = await createRule({
      name: "Complete intake automation",
      trigger: "ticket_created",
      conditions: [],
      actions: [
        { type: "assign_team", value: team._id.toString() },
        { type: "set_priority", value: "High" },
        { type: "add_tag", value: "needs-review" },
        { type: "send_notification", recipient: "ticket_creator", value: "Support received your request" },
        { type: "escalate_ticket", value: "2" },
      ],
    });
    const created = await request(app)
      .post("/api/tickets")
      .set("Cookie", ownerCookie)
      .send({
        title: "Run all workflow actions",
        description: "Verify team, priority, tags, notification, and escalation actions.",
        category: "Network",
      });
    const ticketId = created.body.data.ticket._id;
    const ticket = await Ticket.findById(ticketId);
    const rule = ruleResponse.body.data.rule;
    const execution = await AutomationExecution.findOne({ rule: rule._id });
    const ticketCreatedActivity = await Activity.findOne({ ticket: ticketId, action: "created" });
    const teamAssignmentNotification = await Notification.findOne({
      recipient: teamAgent._id,
      type: "ticket_assigned",
    });
    const replay = await processAutomationEvent({
      ticket,
      trigger: "ticket_created",
      eventKey: `ticket-created:${ticketCreatedActivity._id}:created`,
    });
    const notification = await Notification.findOne({ recipient: owner._id, type: "ticket_updated" });

    expect(created.status).toBe(201);
    expect(ticket.team.toString()).toBe(team._id.toString());
    expect(ticket.assignedTo).toBeNull();
    expect(ticket.priority).toBe("High");
    expect(ticket.severity).toBe("SEV-2");
    expect(ticket.tags).toContain("needs-review");
    expect(ticket.escalationLevel).toBe(2);
    expect(notification.message).toContain("Support received your request");
    expect(teamAssignmentNotification.message).toContain(team.name);
    expect(execution.status).toBe("succeeded");
    expect(execution.actionResults.map((result) => result.type)).toEqual([
      "assign_team",
      "set_priority",
      "add_tag",
      "send_notification",
      "escalate_ticket",
    ]);
    expect(replay).toEqual([]);
    expect(await AutomationExecution.countDocuments({ rule: rule._id })).toBe(1);
  });

  it("records failures when an action target becomes unauthorized and exposes failure history to admins", async () => {
    const owner = await createUser();
    const team = await Team.create({ name: "Temporarily Active Team", members: [] });
    const ruleResponse = await createRule({
      name: "Assign to active team",
      trigger: "ticket_created",
      conditions: [],
      actions: [{ type: "assign_team", value: team._id.toString() }],
    });
    const ticket = await createTicket(owner);
    team.isActive = false;
    await team.save();

    await processAutomationEvent({
      ticket,
      trigger: "ticket_created",
      eventKey: "deactivated-team-event",
    });
    const history = await request(app)
      .get(`/api/automations/${ruleResponse.body.data.rule._id}/executions`)
      .set("Cookie", adminCookie)
      .query({ status: "failed" });
    const duplicate = await processAutomationEvent({
      ticket,
      trigger: "ticket_created",
      eventKey: "deactivated-team-event",
    });

    expect(history.status).toBe(200);
    expect(history.body.data.executions).toHaveLength(1);
    expect(history.body.data.executions[0].error).toContain("no longer an active support team");
    expect(duplicate).toEqual([]);
  });
});
