process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const Comment = require("../models/Comment");
const Activity = require("../models/Activity");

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

async function createTicket(owner, overrides = {}) {
  return Ticket.create({
    title: overrides.title || "Cannot connect to office Wi-Fi",
    description: overrides.description || "The laptop cannot connect to the office wireless network.",
    category: overrides.category || "Network",
    priority: overrides.priority || "Medium",
    status: overrides.status || "Open",
    createdBy: owner._id,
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
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: admin.email, password: "correct-horse-battery" });
  adminCookie = login.headers["set-cookie"];
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("authentication", () => {
  it("registers users with a hashed password and prevents duplicate email", async () => {
    const payload = { name: "New User", email: "new@example.com", password: "safe-password-123" };
    const first = await request(app).post("/api/auth/register").send(payload);
    const duplicate = await request(app).post("/api/auth/register").send(payload);

    expect(first.status).toBe(201);
    expect(first.body.data.user.password).toBeUndefined();
    expect((await User.findOne({ email: payload.email }).select("+password")).password).not.toBe(payload.password);
    expect(duplicate.status).toBe(409);
  });

  it("rejects invalid credentials and returns the signed-in user", async () => {
    const user = await createUser();
    const invalid = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "incorrect-password" });
    const valid = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "correct-horse-battery" });
    const current = await request(app).get("/api/auth/me").set("Cookie", valid.headers["set-cookie"]);

    expect(invalid.status).toBe(401);
    expect(valid.status).toBe(200);
    expect(current.body.data.user.email).toBe(user.email);
  });

  it("validates malformed registration fields", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ name: "X", email: "bad-email", password: "short" });

    expect(response.status).toBe(422);
    expect(response.body.error.details.length).toBeGreaterThan(0);
  });
});

describe("ticket workflows", () => {
  it("creates tickets, filters results, and hides another user's ticket", async () => {
    const owner = await createUser();
    const other = await createUser();
    const ownCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const created = await request(app)
      .post("/api/tickets")
      .set("Cookie", ownCookie)
      .send({
        title: "Laptop keyboard stopped working",
        description: "Several keys stopped responding after the last restart.",
        category: "Hardware",
        priority: "High",
      });
    const otherCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: other.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const forbiddenRead = await request(app)
      .get(`/api/tickets/${created.body.data.ticket._id}`)
      .set("Cookie", otherCookie);
    const forbiddenEdit = await request(app)
      .put(`/api/tickets/${created.body.data.ticket._id}`)
      .set("Cookie", otherCookie)
      .send({ title: "Unauthorized edit attempt" });
    const forbiddenCancel = await request(app)
      .delete(`/api/tickets/${created.body.data.ticket._id}`)
      .set("Cookie", otherCookie);
    const forbiddenComment = await request(app)
      .post(`/api/tickets/${created.body.data.ticket._id}/comments`)
      .set("Cookie", otherCookie)
      .send({ content: "Sneaky comment" });
    const forbiddenActivity = await request(app)
      .get(`/api/tickets/${created.body.data.ticket._id}/activity`)
      .set("Cookie", otherCookie);
    const userList = await request(app).get("/api/tickets").set("Cookie", ownCookie).query({ priority: "High" });
    const emptyQueryList = await request(app)
      .get("/api/tickets")
      .set("Cookie", ownCookie)
      .query({ status: "", category: "", priority: "", search: "" });
    const adminList = await request(app).get("/api/tickets").set("Cookie", adminCookie).query({ search: "keyboard" });

    expect(created.status).toBe(201);
    expect(created.body.data.ticket.ticketNumber).toMatch(/^FT-/);
    expect(forbiddenRead.status).toBe(404);
    expect(forbiddenEdit.status).toBe(404);
    expect(forbiddenCancel.status).toBe(404);
    expect(forbiddenComment.status).toBe(404);
    expect(forbiddenActivity.status).toBe(404);
    expect(userList.body.data.tickets).toHaveLength(1);
    expect(emptyQueryList.status).toBe(200);
    expect(emptyQueryList.body.data.tickets).toHaveLength(1);
    expect(adminList.body.meta.total).toBe(1);
  });

  it("calculates user summaries and admin dashboard metrics from database records", async () => {
    const owner = await createUser();
    await createTicket(owner);
    await createTicket(owner, { title: "Access to design software", category: "Software", status: "Resolved" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const summary = await request(app).get("/api/tickets/summary").set("Cookie", ownerCookie);
    const dashboard = await request(app).get("/api/admin/dashboard").set("Cookie", adminCookie);

    expect(summary.body.data).toMatchObject({ total: 2, open: 1, resolved: 1 });
    expect(dashboard.body.data.summary).toMatchObject({ total: 2, open: 1, resolved: 1 });
    expect(dashboard.body.data.categoryDistribution).toEqual(
      expect.arrayContaining([
        { name: "Network", value: 1 },
        { name: "Software", value: 1 },
      ]),
    );
  });

  it("allows members to edit only their own open tickets", async () => {
    const owner = await createUser();
    const cookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const open = await createTicket(owner);
    const resolved = await createTicket(owner, { title: "Previously resolved issue", status: "Resolved" });
    const updated = await request(app)
      .put(`/api/tickets/${open.id}`)
      .set("Cookie", cookie)
      .send({ title: "Updated office Wi-Fi issue" });
    const denied = await request(app)
      .put(`/api/tickets/${resolved.id}`)
      .set("Cookie", cookie)
      .send({ title: "Try to change a resolved ticket" });

    expect(updated.status).toBe(200);
    expect(updated.body.data.ticket.title).toBe("Updated office Wi-Fi issue");
    expect(denied.status).toBe(409);
  });

  it("allows administrators to assign, resolve, and audit ticket changes", async () => {
    const owner = await createUser();
    const assignee = await createUser({ role: "ADMIN", name: "Support Admin" });
    const ticket = await createTicket(owner);
    const assigned = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: assignee.id });
    const resolved = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Resolved", resolutionDetails: "Replaced the faulty access point." });
    const activity = await Activity.find({ ticket: ticket.id }).sort({ createdAt: 1 });

    expect(assigned.status).toBe(200);
    expect(assigned.body.data.ticket.assignedTo._id).toBe(assignee.id);
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.ticket.status).toBe("Resolved");
    expect(activity.map((entry) => entry.action)).toContain("assigned");
    expect(activity.map((entry) => entry.action)).toContain("resolved");
  });

  it("lets a creator cancel an open ticket without deleting its history", async () => {
    const owner = await createUser();
    const cookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const ticket = await createTicket(owner);
    const response = await request(app)
      .delete(`/api/tickets/${ticket.id}`)
      .set("Cookie", cookie);

    expect(response.status).toBe(200);
    expect(response.body.data.ticket.status).toBe("Cancelled");
    expect(await Ticket.exists({ _id: ticket.id })).toBeTruthy();
    expect(await Activity.exists({ ticket: ticket.id, newValue: "Cancelled" })).toBeTruthy();
  });

  it("records comments and activity while restricting admin endpoints", async () => {
    const owner = await createUser();
    const cookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const ticket = await createTicket(owner);
    const comment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", cookie)
      .send({ content: "I can reproduce this issue on two devices." });
    const comments = await request(app)
      .get(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", cookie);
    const history = await request(app)
      .get(`/api/tickets/${ticket.id}/activity`)
      .set("Cookie", cookie);
    const deniedDashboard = await request(app).get("/api/admin/dashboard").set("Cookie", cookie);
    const deniedUsers = await request(app).get("/api/admin/users").set("Cookie", cookie);
    const deniedAnalytics = await request(app).get("/api/admin/analytics").set("Cookie", cookie);
    const deniedStatus = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", cookie)
      .send({ status: "In Progress" });
    const deniedAssign = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", cookie)
      .send({ assignedTo: admin.id });

    expect(comment.status).toBe(201);
    expect(await Comment.countDocuments({ ticket: ticket.id })).toBe(1);
    expect(comments.body.data.comments[0].content).toContain("reproduce");
    expect(history.body.data.activity.map((item) => item.action)).toContain("commented");
    expect(deniedDashboard.status).toBe(403);
    expect(deniedUsers.status).toBe(403);
    expect(deniedAnalytics.status).toBe(403);
    expect(deniedStatus.status).toBe(403);
    expect(deniedAssign.status).toBe(403);
  });

  it("supports category filtering, pagination, and severity-ordered priority sorting", async () => {
    const owner = await createUser();
    await createTicket(owner, { title: "Low priority software request", category: "Software", priority: "Low" });
    await createTicket(owner, { title: "Critical network outage", category: "Network", priority: "Critical" });
    await createTicket(owner, { title: "High hardware failure", category: "Hardware", priority: "High" });

    const sorted = await request(app)
      .get("/api/tickets")
      .set("Cookie", adminCookie)
      .query({ sortBy: "priority", order: "desc", limit: 2, page: 1 });
    const filtered = await request(app)
      .get("/api/tickets")
      .set("Cookie", adminCookie)
      .query({ category: "Network" });
    const usersEmptyRole = await request(app)
      .get("/api/admin/users")
      .set("Cookie", adminCookie)
      .query({ role: "", search: "" });
    const analytics = await request(app).get("/api/admin/analytics").set("Cookie", adminCookie);

    expect(sorted.status).toBe(200);
    expect(sorted.body.data.tickets.map((t) => t.priority)).toEqual(["Critical", "High"]);
    expect(sorted.body.meta).toMatchObject({ total: 3, pages: 2, page: 1 });
    expect(filtered.body.data.tickets).toHaveLength(1);
    expect(filtered.body.data.tickets[0].category).toBe("Network");
    expect(usersEmptyRole.status).toBe(200);
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.priorities.length).toBeGreaterThan(0);
  });

  it("enforces resolution details, admin priority updates, and blocks comments on closed tickets", async () => {
    const owner = await createUser();
    const ticket = await createTicket(owner);
    const missingResolution = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Resolved" });
    const priorityUpdate = await request(app)
      .put(`/api/tickets/${ticket.id}`)
      .set("Cookie", adminCookie)
      .send({ priority: "Critical" });
    const nonAdminAssign = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: owner.id });
    const closeTicket = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Closed" });
    const blockedComment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", adminCookie)
      .send({ content: "Late comment" });

    expect(missingResolution.status).toBe(422);
    expect(priorityUpdate.status).toBe(200);
    expect(priorityUpdate.body.data.ticket.priority).toBe("Critical");
    expect(nonAdminAssign.status).toBe(422);
    expect(closeTicket.status).toBe(200);
    expect(blockedComment.status).toBe(409);
  });

  it("returns validation errors for malformed ticket input", async () => {
    const owner = await createUser();
    const cookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const response = await request(app).post("/api/tickets").set("Cookie", cookie).send({
      title: "No",
      description: "short",
      category: "Unknown",
    });

    expect(response.status).toBe(422);
    expect(response.body.error.details.length).toBeGreaterThan(0);
  });
});
