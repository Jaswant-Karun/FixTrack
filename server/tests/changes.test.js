process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { ChangeRequest } = require("../models/ChangeRequest");
const ChangeActivity = require("../models/ChangeActivity");
const { Problem } = require("../models/Problem");
const { Ticket } = require("../models/Ticket");

let mongo;
let admin;
let adminCookie;
let agent;
let agentCookie;
let secondAgent;
let secondAgentCookie;
let member;
let memberCookie;

async function createAccount(role, label = role) {
  const account = await User.create({
    name: `${label} Change User`,
    email: `${role.toLowerCase()}-${label.toLowerCase()}-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role,
  });
  const login = await request(app).post("/api/auth/login").send({
    email: account.email,
    password: "correct-horse-battery",
  });
  return { account, cookie: login.headers["set-cookie"] };
}

function changePayload(type = "Emergency", overrides = {}) {
  return {
    type,
    title: `${type} firewall update`,
    description: "Deploy the reviewed configuration update to the production firewall cluster.",
    businessJustification: "Apply the vendor security fix and restore support for current clients.",
    riskAssessment: "A brief connection interruption may occur during the firewall restart.",
    impactAssessment: "External network traffic may pause for up to five minutes.",
    plannedStart: new Date(Date.now() - 60000).toISOString(),
    plannedEnd: new Date(Date.now() + 3600000).toISOString(),
    rollbackPlan: "Restore the last known configuration backup and restart the previous release.",
    ...overrides,
  };
}

async function createIncident(creator, overrides = {}) {
  return Ticket.create({
    title: "Firewall connection drops intermittently",
    description: "Several network sessions fail during firewall policy refresh.",
    category: "Network",
    type: "Incident",
    createdBy: creator._id,
    ...overrides,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  [admin, agent, secondAgent, member] = await Promise.all([
    createAccount("ADMIN", "admin"),
    createAccount("AGENT", "agent"),
    createAccount("AGENT", "second-agent"),
    createAccount("USER", "member"),
  ]);
  adminCookie = admin.cookie;
  agentCookie = agent.cookie;
  secondAgentCookie = secondAgent.cookie;
  memberCookie = member.cookie;
  admin = admin.account;
  agent = agent.account;
  secondAgent = secondAgent.account;
  member = member.account;
});

afterAll(async () => {
  await connectDatabase.disconnectDatabase();
  if (mongo) await mongo.stop();
});

describe("Change management", () => {
  it("restricts the change workspace and validates submitted change data", async () => {
    const deniedList = await request(app).get("/api/changes").set("Cookie", memberCookie);
    expect(deniedList.status).toBe(403);
    const deniedSubmit = await request(app)
      .post("/api/changes")
      .set("Cookie", memberCookie)
      .send(changePayload());
    expect(deniedSubmit.status).toBe(403);

    const invalidOwner = await request(app)
      .post("/api/changes")
      .set("Cookie", agentCookie)
      .send(changePayload("Standard", { owner: member._id.toString() }));
    expect(invalidOwner.status).toBe(422);

    const invalidWindow = await request(app)
      .post("/api/changes")
      .set("Cookie", agentCookie)
      .send(changePayload("Standard", {
        plannedStart: "2026-12-15T12:00:00.000Z",
        plannedEnd: "2026-12-15T11:00:00.000Z",
      }));
    expect(invalidWindow.status).toBe(422);

    const standard = await request(app)
      .post("/api/changes")
      .set("Cookie", agentCookie)
      .send(changePayload("Standard", { owner: agent._id.toString() }));
    expect(standard.status).toBe(201);
    expect(standard.body.data.change.changeNumber).toMatch(/^CHG-/);
    expect(standard.body.data.change.status).toBe("Submitted");
    expect(standard.body.data.change.approvalStatus).toBe("Pending");
    expect(standard.body.data.change.requestedBy._id).toBe(agent._id.toString());
    expect(await ChangeRequest.countDocuments()).toBe(1);

    const adminRequest = await request(app)
      .post("/api/changes")
      .set("Cookie", adminCookie)
      .send(changePayload("Normal", { owner: agent._id.toString() }));
    const selfReview = await request(app)
      .post(`/api/changes/${adminRequest.body.data.change._id}/review`)
      .set("Cookie", adminCookie)
      .send({ notes: "The requester cannot review their own submitted change." });
    expect(selfReview.status).toBe(403);
  });

  it("runs an emergency change through independent approval, implementation, review, and linked-record history", async () => {
    const incident = await createIncident(agent);
    const privateIncident = await createIncident(member, { title: "Restricted firewall issue" });
    const problem = await Problem.create({
      title: "Recurring firewall resets",
      description: "Investigate repeated firewall restarts reported by network users.",
      category: "Network",
      createdBy: agent._id,
    });
    const submitted = await request(app)
      .post("/api/changes")
      .set("Cookie", agentCookie)
      .send(changePayload("Emergency", { owner: agent._id.toString() }));
    expect(submitted.status).toBe(201);
    const changeId = submitted.body.data.change._id;

    const linkableIncidents = await request(app)
      .get("/api/changes/incidents")
      .set("Cookie", agentCookie)
      .query({ changeId, search: "firewall" });
    expect(linkableIncidents.status).toBe(200);
    expect(linkableIncidents.body.data.incidents.map((item) => item._id)).toContain(incident._id.toString());
    expect(linkableIncidents.body.data.incidents.map((item) => item._id)).not.toContain(privateIncident._id.toString());

    const linkedIncident = await request(app)
      .post(`/api/changes/${changeId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: incident._id.toString() });
    expect(linkedIncident.status).toBe(201);
    const duplicateIncident = await request(app)
      .post(`/api/changes/${changeId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: incident._id.toString() });
    expect(duplicateIncident.status).toBe(409);
    const privateLink = await request(app)
      .post(`/api/changes/${changeId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: privateIncident._id.toString() });
    expect(privateLink.status).toBe(422);
    const adminPrivateLink = await request(app)
      .post(`/api/changes/${changeId}/incidents`)
      .set("Cookie", adminCookie)
      .send({ incidentId: privateIncident._id.toString() });
    expect(adminPrivateLink.status).toBe(201);
    const scopedDetail = await request(app).get(`/api/changes/${changeId}`).set("Cookie", agentCookie);
    expect(scopedDetail.body.data.change.linkedIncidents.map((item) => item._id)).toContain(incident._id.toString());
    expect(scopedDetail.body.data.change.linkedIncidents.map((item) => item._id)).not.toContain(privateIncident._id.toString());
    expect(scopedDetail.body.data.activity.filter((item) => item.action === "incident_linked")).toHaveLength(1);

    const linkedProblem = await request(app)
      .post(`/api/changes/${changeId}/problems`)
      .set("Cookie", agentCookie)
      .send({ problemId: problem._id.toString() });
    expect(linkedProblem.status).toBe(201);

    const earlyApproval = await request(app)
      .post(`/api/changes/${changeId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Approved" });
    expect(earlyApproval.status).toBe(409);
    const deniedReview = await request(app)
      .post(`/api/changes/${changeId}/review`)
      .set("Cookie", agentCookie)
      .send({ notes: "Reviewed the security justification and rollback plan." });
    expect(deniedReview.status).toBe(403);

    const reviewed = await request(app)
      .post(`/api/changes/${changeId}/review`)
      .set("Cookie", adminCookie)
      .send({ notes: "Reviewed the emergency risk, impact, and rollback plan." });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.change.status).toBe("Under Review");

    const requesterApproval = await request(app)
      .post(`/api/changes/${changeId}/approval`)
      .set("Cookie", agentCookie)
      .send({ decision: "Approved" });
    expect(requesterApproval.status).toBe(403);
    const approved = await request(app)
      .post(`/api/changes/${changeId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Approved", note: "Emergency remediation is approved." });
    expect(approved.status).toBe(200);
    expect(approved.body.data.change.approvalStatus).toBe("Approved");

    const scheduled = await request(app)
      .post(`/api/changes/${changeId}/schedule`)
      .set("Cookie", adminCookie)
      .send({
        plannedStart: new Date(Date.now() - 30000).toISOString(),
        plannedEnd: new Date(Date.now() + 1800000).toISOString(),
      });
    expect(scheduled.status).toBe(200);
    expect(scheduled.body.data.change.status).toBe("Scheduled");

    const wrongOwnerStart = await request(app)
      .post(`/api/changes/${changeId}/implementation/start`)
      .set("Cookie", secondAgentCookie);
    expect(wrongOwnerStart.status).toBe(403);
    const started = await request(app)
      .post(`/api/changes/${changeId}/implementation/start`)
      .set("Cookie", agentCookie);
    expect(started.status).toBe(200);
    expect(started.body.data.change.status).toBe("Implementing");

    const outcome = await request(app)
      .post(`/api/changes/${changeId}/implementation/outcome`)
      .set("Cookie", agentCookie)
      .send({ result: "Successful", details: "Configuration deployed and connectivity checks passed." });
    expect(outcome.status).toBe(200);
    expect(outcome.body.data.change.status).toBe("Post-Implementation Review");

    const requesterReview = await request(app)
      .post(`/api/changes/${changeId}/post-implementation-review`)
      .set("Cookie", agentCookie)
      .send({ notes: "Emergency change review confirmed the outcome and customer impact." });
    expect(requesterReview.status).toBe(403);
    const reviewedOutcome = await request(app)
      .post(`/api/changes/${changeId}/post-implementation-review`)
      .set("Cookie", adminCookie)
      .send({ notes: "Reviewed monitoring and incident follow-up; no further remediation is needed." });
    expect(reviewedOutcome.status).toBe(200);
    expect(reviewedOutcome.body.data.change.status).toBe("Successful");

    const detail = await request(app).get(`/api/changes/${changeId}`).set("Cookie", adminCookie);
    expect(detail.body.data.change.linkedIncidents).toHaveLength(2);
    expect(detail.body.data.change.linkedProblems).toHaveLength(1);
    expect(detail.body.data.activity.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        "change_submitted",
        "incident_linked",
        "problem_linked",
        "review_started",
        "change_approved",
        "change_scheduled",
        "implementation_started",
        "implementation_succeeded",
        "post_implementation_reviewed",
      ]),
    );
    expect(await ChangeActivity.countDocuments({ change: changeId })).toBeGreaterThanOrEqual(9);

    const summary = await request(app).get("/api/changes/summary").set("Cookie", adminCookie);
    expect(summary.body.data).toMatchObject({ total: 1, pendingApproval: 0, emergencyReviewDue: 0 });
  });

  it("requires a review before rejection and records the rejection reason", async () => {
    const submitted = await request(app)
      .post("/api/changes")
      .set("Cookie", agentCookie)
      .send(changePayload("Normal", { owner: agent._id.toString() }));
    const changeId = submitted.body.data.change._id;
    await request(app)
      .post(`/api/changes/${changeId}/review`)
      .set("Cookie", adminCookie)
      .send({ notes: "Reviewed the planned maintenance window and rollback procedure." });

    const noReason = await request(app)
      .post(`/api/changes/${changeId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Rejected" });
    expect(noReason.status).toBe(422);

    const rejected = await request(app)
      .post(`/api/changes/${changeId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Rejected", note: "The test evidence does not cover the affected network segment." });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.change.status).toBe("Rejected");
    expect(rejected.body.data.change.approvalStatus).toBe("Rejected");
    expect(rejected.body.data.change.rejectedBy._id).toBe(admin._id.toString());
  });

  it("records a failed implementation outcome after a normal change is approved and scheduled", async () => {
    const submitted = await request(app)
      .post("/api/changes")
      .set("Cookie", agentCookie)
      .send(changePayload("Normal", { owner: agent._id.toString() }));
    const changeId = submitted.body.data.change._id;
    await request(app)
      .post(`/api/changes/${changeId}/review`)
      .set("Cookie", adminCookie)
      .send({ notes: "Reviewed the business impact and the recovery procedure." });
    await request(app)
      .post(`/api/changes/${changeId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Approved", note: "Approved for the proposed window." });
    await request(app)
      .post(`/api/changes/${changeId}/schedule`)
      .set("Cookie", adminCookie)
      .send({
        plannedStart: new Date(Date.now() - 30000).toISOString(),
        plannedEnd: new Date(Date.now() + 1800000).toISOString(),
      });
    await request(app).post(`/api/changes/${changeId}/implementation/start`).set("Cookie", agentCookie);

    const failed = await request(app)
      .post(`/api/changes/${changeId}/implementation/outcome`)
      .set("Cookie", agentCookie)
      .send({ result: "Failed", details: "Health checks detected elevated packet loss after deployment." });
    expect(failed.status).toBe(200);
    expect(failed.body.data.change.status).toBe("Failed");
    expect(failed.body.data.change.implementationResult).toBe("Failed");
    expect(failed.body.data.change.implementationDetails).toContain("packet loss");
  });
});
