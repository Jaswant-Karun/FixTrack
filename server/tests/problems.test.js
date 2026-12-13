process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Problem } = require("../models/Problem");
const { Ticket } = require("../models/Ticket");

let mongo;
let admin;
let adminCookie;
let agent;
let agentCookie;
let member;
let memberCookie;

async function createAccount(role, label = role) {
  const account = await User.create({
    name: `${label} Problem User`,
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

async function createIncident(creator, overrides = {}) {
  return Ticket.create({
    title: "Laptop display turns black after sleep",
    description: "Laptop display remains black after waking from sleep and requires a forced restart.",
    category: "Hardware",
    type: "Incident",
    createdBy: creator._id,
    ...overrides,
  });
}

const problemPayload = (overrides = {}) => ({
  title: "Laptop display failures after sleep",
  description: "Investigate recurring reports of laptop displays remaining black after sleep.",
  category: "Hardware",
  ...overrides,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  [admin, agent, member] = await Promise.all([
    createAccount("ADMIN", "admin"),
    createAccount("AGENT", "agent"),
    createAccount("USER", "member"),
  ]);
  adminCookie = admin.cookie;
  agentCookie = agent.cookie;
  memberCookie = member.cookie;
  admin = admin.account;
  agent = agent.account;
  member = member.account;
});

afterAll(async () => {
  await connectDatabase.disconnectDatabase();
  if (mongo) await mongo.stop();
});

describe("Problem management", () => {
  it("restricts access to support staff and validates problem owners", async () => {
    const publicList = await request(app).get("/api/problems").set("Cookie", memberCookie);
    expect(publicList.status).toBe(403);
    const publicCreate = await request(app)
      .post("/api/problems")
      .set("Cookie", memberCookie)
      .send(problemPayload());
    expect(publicCreate.status).toBe(403);

    const invalidOwner = await request(app)
      .post("/api/problems")
      .set("Cookie", agentCookie)
      .send(problemPayload({ owner: member._id.toString() }));
    expect(invalidOwner.status).toBe(422);

    const created = await request(app)
      .post("/api/problems")
      .set("Cookie", agentCookie)
      .send(problemPayload({ owner: agent._id.toString() }));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.data.problem.problemNumber).toMatch(/^PRB-/);
    expect(created.body.data.problem.status).toBe("Open");
    expect(created.body.data.problem.rootCause).toBe("");
    expect(created.body.data.problem.owner._id).toBe(agent._id.toString());
    expect(await Problem.countDocuments()).toBe(1);
  });

  it("suggests historical incidents without confirming links or inferring a root cause", async () => {
    const accessibleIncident = await createIncident(agent);
    await createIncident(member, { title: "Laptop display black after sleep again" });
    const created = await request(app)
      .post("/api/problems")
      .set("Cookie", agentCookie)
      .send(problemPayload());
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const problemId = created.body.data.problem._id;

    const linkableIncidents = await request(app)
      .get("/api/problems/incidents")
      .set("Cookie", agentCookie)
      .query({ problemId, search: "Laptop display" });
    expect(linkableIncidents.status).toBe(200);
    expect(linkableIncidents.body.data.incidents.map((ticket) => ticket._id)).toEqual([
      accessibleIncident._id.toString(),
    ]);

    const suggestions = await request(app)
      .get("/api/problems/suggestions")
      .set("Cookie", agentCookie)
      .query({
        problemId,
        category: "Hardware",
        title: "Laptop display black after sleep",
        description: "Investigate laptop display waking black",
      });
    expect(suggestions.status).toBe(200);
    expect(suggestions.body.data.suggestions.map((ticket) => ticket._id)).toContain(accessibleIncident._id.toString());
    expect(suggestions.body.data.suggestions).toHaveLength(1);
    expect(suggestions.body.data.suggestions[0].confirmed).toBe(false);
    expect(suggestions.body.data.suggestions[0].matchReasons).toEqual(
      expect.arrayContaining([expect.stringContaining("Shared keywords")]),
    );

    const problem = await request(app).get(`/api/problems/${problemId}`).set("Cookie", agentCookie);
    expect(problem.body.data.problem.rootCause).toBe("");
    expect(problem.body.data.problem.linkedIncidents).toHaveLength(0);
  });

  it("links only accessible incidents and records investigation, owner, and closure history", async () => {
    const incident = await createIncident(agent);
    const inaccessibleIncident = await createIncident(member);
    const serviceRequest = await Ticket.create({
      title: "New laptop request",
      description: "Please provide a replacement laptop for the new team member.",
      category: "Hardware",
      type: "Service Request",
      createdBy: agent._id,
    });
    const created = await request(app)
      .post("/api/problems")
      .set("Cookie", adminCookie)
      .send(problemPayload());
    expect(created.status).toBe(201);
    const problemId = created.body.data.problem._id;

    const deniedLink = await request(app)
      .post(`/api/problems/${problemId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: inaccessibleIncident._id.toString() });
    expect(deniedLink.status).toBe(422);

    const wrongTicketType = await request(app)
      .post(`/api/problems/${problemId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: serviceRequest._id.toString() });
    expect(wrongTicketType.status).toBe(422);

    const linked = await request(app)
      .post(`/api/problems/${problemId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: incident._id.toString() });
    expect(linked.status).toBe(201);
    const duplicate = await request(app)
      .post(`/api/problems/${problemId}/incidents`)
      .set("Cookie", agentCookie)
      .send({ incidentId: incident._id.toString() });
    expect(duplicate.status).toBe(409);

    const note = await request(app)
      .post(`/api/problems/${problemId}/notes`)
      .set("Cookie", agentCookie)
      .send({ note: "Compared the device logs and reproduced the display wake failure." });
    expect(note.status).toBe(201);

    const prematureKnownError = await request(app)
      .patch(`/api/problems/${problemId}`)
      .set("Cookie", agentCookie)
      .send({ status: "Known Error" });
    expect(prematureKnownError.status).toBe(422);

    const updated = await request(app)
      .patch(`/api/problems/${problemId}`)
      .set("Cookie", agentCookie)
      .send({
        status: "Known Error",
        rootCause: "A verified display driver defect prevents the panel from waking.",
        workaround: "Restart the display adapter to restore the panel.",
        owner: admin._id.toString(),
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.problem.owner._id).toBe(admin._id.toString());

    const clearedKnownCause = await request(app)
      .patch(`/api/problems/${problemId}`)
      .set("Cookie", agentCookie)
      .send({ rootCause: "" });
    expect(clearedKnownCause.status).toBe(422);

    const prematureResolution = await request(app)
      .patch(`/api/problems/${problemId}`)
      .set("Cookie", agentCookie)
      .send({ status: "Resolved" });
    expect(prematureResolution.status).toBe(422);

    const prematureClose = await request(app)
      .patch(`/api/problems/${problemId}`)
      .set("Cookie", adminCookie)
      .send({ status: "Closed" });
    expect(prematureClose.status).toBe(422);

    const closed = await request(app)
      .patch(`/api/problems/${problemId}`)
      .set("Cookie", adminCookie)
      .send({
        status: "Closed",
        permanentResolution: "Deploy the corrected display driver to affected laptops.",
        closureDetails: "The permanent driver fix was deployed and verified against linked incidents.",
      });
    expect(closed.status).toBe(200);
    expect(closed.body.data.problem.closedAt).toBeTruthy();
    expect(closed.body.data.problem.closureDetails).toContain("deployed");

    const history = await request(app).get(`/api/problems/${problemId}`).set("Cookie", adminCookie);
    expect(history.body.data.problem.linkedIncidents).toHaveLength(1);
    expect(history.body.data.activity.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(["incident_linked", "investigation_note_added", "root_cause_recorded", "problem_closed"]),
    );

    const unlinked = await request(app)
      .delete(`/api/problems/${problemId}/incidents/${incident._id}`)
      .set("Cookie", agentCookie);
    expect(unlinked.status).toBe(200);
    const afterUnlink = await request(app).get(`/api/problems/${problemId}`).set("Cookie", agentCookie);
    expect(afterUnlink.body.data.problem.linkedIncidents).toHaveLength(0);
    const summary = await request(app).get("/api/problems/summary").set("Cookie", adminCookie);
    expect(summary.body.data).toMatchObject({ total: 1, closed: 1, linkedIncidentCount: 0 });
  });
});
