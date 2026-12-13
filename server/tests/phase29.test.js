process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const AuditLog = require("../models/AuditLog");
const DuplicateSuggestion = require("../models/DuplicateSuggestion");

let mongo;
let admin;
let adminCookie;

async function createUser(overrides = {}) {
  return User.create({
    name: overrides.name || "Test User",
    email: overrides.email || `user-${Math.random().toString(36).slice(2)}@example.com`,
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

async function createIncident(owner, overrides = {}) {
  return Ticket.create({
    type: "Incident",
    title: overrides.title || "Outlook cannot sync after password reset",
    description: overrides.description || "Outlook stops syncing mail after the account password is reset.",
    category: overrides.category || "Software",
    createdBy: owner._id,
    ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
  admin = await createUser({ name: "Admin User", role: "ADMIN" });
  adminCookie = await loginCookie(admin);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("Phase 29 audit logging", () => {
  it("records successful authentication, ticket creation, assignment, and role changes", async () => {
    const owner = await createUser();
    const agent = await createUser({ role: "AGENT" });
    const ownerCookie = await loginCookie(owner);

    const created = await request(app)
      .post("/api/tickets")
      .set("Cookie", ownerCookie)
      .send({
        title: "Laptop audio stopped working",
        description: "The laptop no longer plays audio through the internal speakers.",
        category: "Hardware",
      });
    const ticketId = created.body.data.ticket._id;
    await request(app)
      .patch(`/api/tickets/${ticketId}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: agent._id.toString() })
      .expect(200);
    await request(app)
      .patch(`/api/admin/users/${owner._id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "AGENT" })
      .expect(200);

    const entries = await AuditLog.find({}).sort({ createdAt: 1 });
    expect(entries.some((entry) => entry.action === "authentication.login_succeeded" && entry.actor.equals(owner._id))).toBe(true);

    const ticketEvents = entries.filter((entry) => entry.resourceId === ticketId);
    expect(ticketEvents.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(["ticket.created", "ticket.assignment_changed"]),
    );
    const assignment = ticketEvents.find((entry) => entry.action === "ticket.assignment_changed");
    expect(assignment.before.assignedTo).toBeNull();
    expect(assignment.after.assignedTo).toBe(agent._id.toString());

    const roleChange = entries.find((entry) => entry.action === "user.role_changed");
    expect(roleChange.before).toEqual({ role: "USER" });
    expect(roleChange.after).toEqual({ role: "AGENT" });
  });

  it("restricts audit log access to administrators and blocks mutation", async () => {
    const user = await createUser();
    const userCookie = await loginCookie(user);
    await AuditLog.create({
      actor: admin._id,
      action: "test.recorded",
      resourceType: "ticket",
      resourceId: "ticket-id",
      after: { status: "Open" },
    });

    await request(app).get("/api/admin/audit-logs").set("Cookie", userCookie).expect(403);
    await request(app).post("/api/admin/audit-logs").set("Cookie", userCookie).send({}).expect(403);
    await request(app).patch("/api/admin/audit-logs/id").set("Cookie", userCookie).send({}).expect(403);
    await request(app).delete("/api/admin/audit-logs/id").set("Cookie", userCookie).expect(403);

    const listed = await request(app).get("/api/admin/audit-logs").set("Cookie", adminCookie).expect(200);
    expect(listed.body.data.logs.map((entry) => entry.action)).toContain("test.recorded");
    const recordCount = await AuditLog.countDocuments();
    await expect(AuditLog.updateOne({}, { $set: { action: "tampered" } })).rejects.toThrow("append-only");
    await expect(AuditLog.deleteOne({})).rejects.toThrow("append-only");
    expect(await AuditLog.countDocuments()).toBe(recordCount);
  });
});

describe("Phase 29 duplicate incident suggestions", () => {
  it("normalizes candidate text, enforces requester scope, and observes the time window", async () => {
    const owner = await createUser();
    const otherOwner = await createUser();
    const ownerCookie = await loginCookie(owner);
    const ownCandidate = await createIncident(owner, {
      title: "Outlook: cannot sync after password reset!",
      description: "Outlook stops syncing mail after the account password is reset.",
    });
    const privateCandidate = await createIncident(otherOwner);
    const oldCandidate = await createIncident(owner, {
      createdAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000),
    });

    const response = await request(app)
      .post("/api/tickets/duplicates/check")
      .set("Cookie", ownerCookie)
      .send({
        title: "Outlook cannot sync after password reset",
        description: "Outlook stops syncing mail after the account password is reset.",
        category: "Software",
      })
      .expect(200);

    const candidateIds = response.body.data.matches.map((match) => match.ticket._id);
    expect(candidateIds).toContain(ownCandidate._id.toString());
    expect(candidateIds).not.toContain(privateCandidate._id.toString());
    expect(candidateIds).not.toContain(oldCandidate._id.toString());
    expect(JSON.stringify(response.body)).not.toContain(privateCandidate.title);
    expect(response.body.data.matches[0].reasons).toContain("Same category");
  });

  it("persists staff confirmation and dismissal without linking or merging tickets", async () => {
    const owner = await createUser();
    const first = await createIncident(owner);
    const second = await createIncident(owner, {
      title: "Outlook cannot sync after password reset",
      description: "After the password reset, Outlook stopped synchronizing new email.",
    });
    const third = await createIncident(owner, {
      title: "Outlook cannot sync after password reset",
      description: "Mail synchronization stops in Outlook following an account password reset.",
    });
    const ownerCookie = await loginCookie(owner);

    const suggestions = await request(app)
      .get(`/api/tickets/${first._id}/duplicates`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const candidateIds = suggestions.body.data.suggestions.map((suggestion) => suggestion.candidateTicket._id);
    expect(candidateIds).toEqual(expect.arrayContaining([second._id.toString(), third._id.toString()]));

    await request(app)
      .post(`/api/tickets/${first._id}/duplicates/${second._id}`)
      .set("Cookie", ownerCookie)
      .send({ decision: "confirmed" })
      .expect(403);

    await request(app)
      .post(`/api/tickets/${first._id}/duplicates/${second._id}`)
      .set("Cookie", adminCookie)
      .send({ decision: "confirmed" })
      .expect(200);
    await request(app)
      .post(`/api/tickets/${first._id}/duplicates/${third._id}`)
      .set("Cookie", adminCookie)
      .send({ decision: "dismissed" })
      .expect(200);

    const refreshed = await request(app)
      .get(`/api/tickets/${first._id}/duplicates`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(refreshed.body.data.suggestions.find((item) => item.candidateTicket._id === second._id.toString()).status)
      .toBe("confirmed");
    expect(refreshed.body.data.suggestions.find((item) => item.candidateTicket._id === third._id.toString()).status)
      .toBe("dismissed");
    expect((await Ticket.findById(first._id)).relatedIncidents).toHaveLength(0);
    expect(await DuplicateSuggestion.countDocuments({ status: "confirmed" })).toBe(1);
    expect(await DuplicateSuggestion.countDocuments({ status: "dismissed" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "duplicate_suggestion.confirmed" })).toBe(1);
  });
});
