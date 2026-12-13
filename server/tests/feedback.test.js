process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const Feedback = require("../models/Feedback");

let mongo;
let admin;
let adminCookie;

async function createUser(overrides = {}) {
  return User.create({
    name: overrides.name || "Feedback User",
    email: overrides.email || `feedback-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role: overrides.role || "USER",
  });
}

async function login(user) {
  return (
    await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "correct-horse-battery" })
  ).headers["set-cookie"];
}

async function createTicket(owner, overrides = {}) {
  return Ticket.create({
    title: "Resolved network issue",
    description: "The office network connection stopped working.",
    category: "Network",
    status: "Resolved",
    resolvedAt: new Date(),
    createdBy: owner._id,
    ...overrides,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  admin = await createUser({ name: "Feedback Admin", role: "ADMIN" });
  adminCookie = await login(admin);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("customer ticket feedback", () => {
  it("restricts feedback to the ticket requester and resolved tickets", async () => {
    const owner = await createUser();
    const otherUser = await createUser();
    const ownerCookie = await login(owner);
    const otherCookie = await login(otherUser);
    const openTicket = await createTicket(owner, { status: "Open", resolvedAt: null });
    const resolvedTicket = await createTicket(owner);

    const premature = await request(app)
      .post(`/api/tickets/${openTicket.id}/feedback`)
      .set("Cookie", ownerCookie)
      .send({ rating: 5 });
    const nonOwnerSubmit = await request(app)
      .post(`/api/tickets/${resolvedTicket.id}/feedback`)
      .set("Cookie", otherCookie)
      .send({ rating: 5 });
    const nonOwnerRead = await request(app)
      .get(`/api/tickets/${resolvedTicket.id}/feedback`)
      .set("Cookie", otherCookie);
    const adminRead = await request(app)
      .get(`/api/tickets/${resolvedTicket.id}/feedback`)
      .set("Cookie", adminCookie);

    expect(premature.status).toBe(409);
    expect(nonOwnerSubmit.status).toBe(403);
    expect(nonOwnerRead.status).toBe(403);
    expect(adminRead.status).toBe(200);
    expect(adminRead.body.data.feedback).toBeNull();
    expect(await Feedback.countDocuments()).toBe(0);
  });

  it("stores one immutable rating per eligible ticket and snapshots its assigned agent", async () => {
    const owner = await createUser();
    const agent = await createUser({ name: "Assigned Agent", role: "AGENT" });
    const ownerCookie = await login(owner);
    const ticket = await createTicket(owner, { assignedTo: agent._id });

    const invalid = await request(app)
      .post(`/api/tickets/${ticket.id}/feedback`)
      .set("Cookie", ownerCookie)
      .send({ rating: 6 });
    const submitted = await request(app)
      .post(`/api/tickets/${ticket.id}/feedback`)
      .set("Cookie", ownerCookie)
      .send({ rating: 5, comment: "The fix worked well." });
    const duplicate = await request(app)
      .post(`/api/tickets/${ticket.id}/feedback`)
      .set("Cookie", ownerCookie)
      .send({ rating: 1, comment: "Attempted revision" });
    const persisted = await Feedback.findOne({ ticket: ticket._id });
    const readBack = await request(app)
      .get(`/api/tickets/${ticket.id}/feedback`)
      .set("Cookie", ownerCookie);

    expect(invalid.status).toBe(422);
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.feedback.rating).toBe(5);
    expect(submitted.body.data.feedback.comment).toBe("The fix worked well.");
    expect(persisted.agent.toString()).toBe(agent.id);
    expect(persisted.submittedBy.toString()).toBe(owner.id);
    expect(persisted.submittedAt).toBeInstanceOf(Date);
    expect(duplicate.status).toBe(409);
    expect(await Feedback.countDocuments({ ticket: ticket._id })).toBe(1);
    expect(readBack.body.data.feedback.rating).toBe(5);
  });

  it("reports only saved ratings and omits agents without feedback", async () => {
    const agent = await createUser({ name: "Rated Agent", role: "AGENT" });
    const firstOwner = await createUser();
    const secondOwner = await createUser();
    const unassignedOwner = await createUser();
    const firstCookie = await login(firstOwner);
    const secondCookie = await login(secondOwner);
    const unassignedCookie = await login(unassignedOwner);
    const firstTicket = await createTicket(firstOwner, { assignedTo: agent._id });
    const secondTicket = await createTicket(secondOwner, { assignedTo: agent._id });
    const unassignedTicket = await createTicket(unassignedOwner);

    await request(app).post(`/api/tickets/${firstTicket.id}/feedback`).set("Cookie", firstCookie).send({ rating: 4 });
    await request(app).post(`/api/tickets/${secondTicket.id}/feedback`).set("Cookie", secondCookie).send({ rating: 5 });
    await request(app).post(`/api/tickets/${unassignedTicket.id}/feedback`).set("Cookie", unassignedCookie).send({ rating: 1 });

    const overview = await request(app).get("/api/admin/feedback?page=1&limit=2").set("Cookie", adminCookie);
    const denied = await request(app).get("/api/admin/feedback").set("Cookie", firstCookie);
    const emptyOverview = await request(app).get("/api/admin/feedback").set("Cookie", adminCookie);

    expect(overview.status).toBe(200);
    expect(overview.body.data.summary).toEqual({ count: 3, averageRating: 3.33 });
    expect(overview.body.data.distribution).toEqual([
      { rating: 1, count: 1 },
      { rating: 4, count: 1 },
      { rating: 5, count: 1 },
    ]);
    expect(overview.body.data.trends).toHaveLength(1);
    expect(overview.body.data.trends[0].count).toBe(3);
    expect(overview.body.data.agentReports).toEqual([
      expect.objectContaining({
        agent: expect.objectContaining({ _id: agent.id, name: "Rated Agent" }),
        count: 2,
        averageRating: 4.5,
      }),
    ]);
    expect(overview.body.data.feedback).toHaveLength(2);
    expect(overview.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, pages: 2 });
    expect(denied.status).toBe(403);
    expect(emptyOverview.body.data.agentReports).toHaveLength(1);
  });
});
