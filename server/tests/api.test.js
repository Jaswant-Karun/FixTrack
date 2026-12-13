process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const { Team } = require("../models/Team");
const Comment = require("../models/Comment");
const Activity = require("../models/Activity");
const Notification = require("../models/Notification");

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

  it("ignores role elevation during public registration and never returns password hashes on login", async () => {
    const registered = await request(app).post("/api/auth/register").send({
      name: "Role Test",
      email: "roletest@example.com",
      password: "safe-password-123",
      role: "ADMIN",
    });
    const login = await request(app).post("/api/auth/login").send({
      email: "roletest@example.com",
      password: "safe-password-123",
    });

    expect(registered.status).toBe(201);
    expect(registered.body.data.user.role).toBe("USER");
    expect(login.status).toBe(200);
    expect(login.body.data.user.password).toBeUndefined();
  });

  it("rejects unauthenticated, invalid, and expired tokens and clears session on logout", async () => {
    const user = await createUser();
    const unauthenticated = await request(app).get("/api/auth/me");
    const tampered = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer invalid.jwt.token");
    const expiredToken = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: -1 });
    const expired = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${expiredToken}`);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "correct-horse-battery" });
    const logout = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", login.headers["set-cookie"]);

    expect(unauthenticated.status).toBe(401);
    expect(tampered.status).toBe(401);
    expect(expired.status).toBe(401);
    expect(logout.status).toBe(200);
    expect(logout.headers["set-cookie"][0]).toMatch(/fixtrack_token=;/);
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
    const other = await createUser();
    const ownerTicket = await createTicket(owner);
    await createTicket(owner, { title: "Access to design software", category: "Software", status: "Resolved" });
    const otherTicket = await createTicket(other, { title: "Private ticket for another user" });
    await Activity.create([
      { ticket: ownerTicket._id, performedBy: owner._id, action: "created", newValue: ownerTicket.ticketNumber },
      { ticket: otherTicket._id, performedBy: other._id, action: "created", newValue: otherTicket.ticketNumber },
    ]);
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const summary = await request(app).get("/api/tickets/summary").set("Cookie", ownerCookie);
    const dashboard = await request(app).get("/api/admin/dashboard").set("Cookie", adminCookie);

    expect(summary.body.data).toMatchObject({ total: 2, open: 1, resolved: 1 });
    expect(summary.body.data.recentActivity).toHaveLength(1);
    expect(summary.body.data.recentActivity[0].ticket.ticketNumber).toBe(ownerTicket.ticketNumber);
    expect(dashboard.body.data.summary).toMatchObject({ total: 3, open: 2, resolved: 1 });
    expect(dashboard.body.data.categoryDistribution).toEqual(
      expect.arrayContaining([
        { name: "Network", value: 2 },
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

  it("notifies team members when a ticket is assigned to their team queue", async () => {
    const owner = await createUser();
    const agent = await createUser({ role: "AGENT", name: "Team Queue Agent" });
    const team = await Team.create({ name: "Network Queue", members: [agent._id] });
    const ticket = await createTicket(owner);

    const assigned = await request(app)
      .patch(`/api/tickets/${ticket._id}/assign`)
      .set("Cookie", adminCookie)
      .send({ team: team._id.toString() });
    const notification = await Notification.findOne({ recipient: agent._id, type: "ticket_assigned" });

    expect(assigned.status).toBe(200);
    expect(assigned.body.data.ticket.team._id).toBe(team._id.toString());
    expect(assigned.body.data.ticket.assignedTo).toBeNull();
    expect(notification).toBeTruthy();
    expect(notification.link).toBe(`/agent/tickets/${ticket._id}`);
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

  it("keeps internal notes and their activity out of user APIs and limits private-note mentions to staff", async () => {
    const owner = await createUser();
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const agent = await createUser({ role: "AGENT", name: "Assigned Agent" });
    const agentCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: agent.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const ticket = await createTicket(owner);
    await Ticket.updateOne({ _id: ticket.id }, { assignedTo: agent._id });

    const publicComment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie)
      .send({ content: "Customer-visible update" });
    const rejectedPrivateNote = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie)
      .send({ content: "Should not be accepted", visibility: "internal" });
    const internalNote = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", adminCookie)
      .send({
        content: "Private troubleshooting details",
        visibility: "internal",
        mentions: [agent.id],
      });
    const userComments = await request(app)
      .get(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie);
    const staffComments = await request(app)
      .get(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", adminCookie);
    const userActivity = await request(app)
      .get(`/api/tickets/${ticket.id}/activity`)
      .set("Cookie", ownerCookie);
    const userDashboard = await request(app).get("/api/tickets/summary").set("Cookie", ownerCookie);
    const userNotifications = await request(app).get("/api/notifications").set("Cookie", ownerCookie);
    const agentNotifications = await request(app).get("/api/notifications").set("Cookie", agentCookie);

    expect(publicComment.status).toBe(201);
    expect(rejectedPrivateNote.status).toBe(403);
    expect(internalNote.status).toBe(201);
    expect(internalNote.body.data.comment.visibility).toBe("internal");
    expect(userComments.body.data.comments.map((item) => item.content)).toEqual(["Customer-visible update"]);
    expect(staffComments.body.data.comments.map((item) => item.visibility)).toEqual(["public", "internal"]);
    expect(userActivity.body.data.activity.map((item) => item.action)).not.toContain("internal_note_added");
    expect(userDashboard.body.data.recentActivity.map((item) => item.action)).not.toContain("internal_note_added");
    expect(userNotifications.body.data.notifications).toHaveLength(0);
    expect(agentNotifications.body.data.notifications.map((item) => item.type)).toEqual(
      expect.arrayContaining(["new_comment", "mention"]),
    );
    expect(agentNotifications.body.data.notifications.find((item) => item.type === "new_comment").message)
      .not.toContain("Private troubleshooting details");
  });

  it("allows ticket readers to follow and unfollow without exposing the follower list", async () => {
    const owner = await createUser();
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const ticket = await createTicket(owner);

    const before = await request(app).get(`/api/tickets/${ticket.id}/follow`).set("Cookie", ownerCookie);
    const followed = await request(app).post(`/api/tickets/${ticket.id}/follow`).set("Cookie", ownerCookie);
    const followedAgain = await request(app).post(`/api/tickets/${ticket.id}/follow`).set("Cookie", ownerCookie);
    const ticketResponse = await request(app).get(`/api/tickets/${ticket.id}`).set("Cookie", ownerCookie);
    const unfollowed = await request(app).delete(`/api/tickets/${ticket.id}/follow`).set("Cookie", ownerCookie);
    const activity = await request(app).get(`/api/tickets/${ticket.id}/activity`).set("Cookie", ownerCookie);

    expect(before.body.data).toEqual({ isFollowing: false, followerCount: 0 });
    expect(followed.body.data).toEqual({ isFollowing: true, followerCount: 1 });
    expect(followedAgain.body.data).toEqual({ isFollowing: true, followerCount: 1 });
    expect(ticketResponse.body.data.ticket.followers).toBeUndefined();
    expect(unfollowed.body.data).toEqual({ isFollowing: false, followerCount: 0 });
    expect(activity.body.data.activity.filter((item) => item.action === "followed")).toHaveLength(1);
    expect(activity.body.data.activity.filter((item) => item.action === "unfollowed")).toHaveLength(1);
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

  it("handles missing resources, malformed IDs, unassignment, and resolution retention on close", async () => {
    const owner = await createUser();
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const missingId = new mongoose.Types.ObjectId().toString();

    const [missingGet, missingPut, missingDelete, missingStatus, missingAssign, badId] = await Promise.all([
      request(app).get(`/api/tickets/${missingId}`).set("Cookie", adminCookie),
      request(app).put(`/api/tickets/${missingId}`).set("Cookie", adminCookie).send({ title: "Missing ticket" }),
      request(app).delete(`/api/tickets/${missingId}`).set("Cookie", adminCookie),
      request(app).patch(`/api/tickets/${missingId}/status`).set("Cookie", adminCookie).send({ status: "Closed" }),
      request(app).patch(`/api/tickets/${missingId}/assign`).set("Cookie", adminCookie).send({ assignedTo: admin.id }),
      request(app).get("/api/tickets/not-a-valid-id").set("Cookie", adminCookie),
    ]);

    expect(missingGet.status).toBe(404);
    expect(missingPut.status).toBe(404);
    expect(missingDelete.status).toBe(404);
    expect(missingStatus.status).toBe(404);
    expect(missingAssign.status).toBe(404);
    expect(badId.status).toBe(422);

    const ticket = await createTicket(owner);
    const missingAssignee = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: missingId });
    await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: admin.id });
    const unassigned = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: null });

    expect(missingAssignee.status).toBe(404);
    expect(unassigned.status).toBe(200);
    expect(unassigned.body.data.ticket.assignedTo).toBeNull();

    await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Resolved", resolutionDetails: "Updated firewall rules." });
    const closed = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Closed", resolutionDetails: "" });
    const userReopen = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", ownerCookie)
      .send({ status: "Open" });
    const userEditClosed = await request(app)
      .put(`/api/tickets/${ticket.id}`)
      .set("Cookie", ownerCookie)
      .send({ title: "Attempt to edit closed" });

    expect(closed.status).toBe(200);
    expect(closed.body.data.ticket.resolutionDetails).toBe("Updated firewall rules.");
    expect(userReopen.status).toBe(403);
    expect(userEditClosed.status).toBe(409);
  });

  it("exposes admin user ticket counts, critical alerts, and role-management safeguards", async () => {
    const owner = await createUser({ name: "Ticket Creator" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const critical = await createTicket(owner, {
      title: "Production database unreachable",
      priority: "Critical",
      category: "Network",
    });

    const userPriorityAttempt = await request(app)
      .put(`/api/tickets/${critical.id}`)
      .set("Cookie", ownerCookie)
      .send({ title: "Updated title", priority: "Low" });
    const userRoleEscalation = await request(app)
      .patch(`/api/admin/users/${owner.id}/role`)
      .set("Cookie", ownerCookie)
      .send({ role: "ADMIN" });

    const dashboard = await request(app).get("/api/admin/dashboard").set("Cookie", adminCookie);
    const users = await request(app).get("/api/admin/users").set("Cookie", adminCookie);
    const ownerEntry = users.body.data.users.find((u) => u._id === owner.id);
    const selfDemote = await request(app)
      .patch(`/api/admin/users/${admin.id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "USER" });
    const promoteOwner = await request(app)
      .patch(`/api/admin/users/${owner.id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "ADMIN" });

    expect(userPriorityAttempt.status).toBe(200);
    expect(userPriorityAttempt.body.data.ticket.priority).toBe("Critical");
    expect(userRoleEscalation.status).toBe(403);
    expect(dashboard.body.data.summary.totalUsers).toBe(2);
    expect(dashboard.body.data.summary.critical).toBe(1);
    expect(dashboard.body.data.criticalAlerts).toHaveLength(1);
    expect(dashboard.body.data.criticalAlerts[0]._id).toBe(critical.id);
    expect(ownerEntry.ticketCount).toBe(1);
    expect(selfDemote.status).toBe(409);
    expect(promoteOwner.status).toBe(200);
    expect(promoteOwner.body.data.user.role).toBe("ADMIN");
  });

  it("rejects empty comments and direct activity manipulation while ordering comments chronologically", async () => {
    const owner = await createUser({ name: "Comment Author" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const ticket = await createTicket(owner);

    const blankComment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie)
      .send({ content: "   " });
    const firstComment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie)
      .send({ content: "First update from user" });
    const secondComment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", adminCookie)
      .send({ content: "Support team is investigating" });
    const comments = await request(app)
      .get(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie);
    const editActivityAttempt = await request(app)
      .put(`/api/tickets/${ticket.id}/activity`)
      .set("Cookie", ownerCookie)
      .send({ action: "resolved" });

    expect(blankComment.status).toBe(422);
    expect(firstComment.status).toBe(201);
    expect(secondComment.status).toBe(201);
    expect(comments.body.data.comments.map((c) => c.content)).toEqual([
      "First update from user",
      "Support team is investigating",
    ]);
    expect(editActivityAttempt.status).toBe(404);
  });

  it("supports combined search, assignee, creation date range, sorting, and pagination", async () => {
    const owner = await createUser({ name: "Search Tester" });
    const janTicket = await Ticket.create({
      title: "VPN gateway timeout",
      description: "Gateway drops packets during peak hours.",
      category: "Network",
      priority: "High",
      status: "In Progress",
      createdBy: owner._id,
      assignedTo: admin._id,
      createdAt: new Date("2026-01-10T10:00:00.000Z"),
      updatedAt: new Date("2026-01-10T10:00:00.000Z"),
    });
    await Ticket.create({
      title: "VPN certificate renewal",
      description: "Need renewal before next month.",
      category: "Network",
      priority: "Low",
      status: "Open",
      createdBy: owner._id,
      assignedTo: null,
      createdAt: new Date("2026-02-15T10:00:00.000Z"),
      updatedAt: new Date("2026-02-15T10:00:00.000Z"),
    });

    const combined = await request(app)
      .get("/api/tickets")
      .set("Cookie", adminCookie)
      .query({
        search: "gateway",
        status: "In Progress",
        category: "Network",
        priority: "High",
        assignedTo: admin.id,
        createdFrom: "2026-01-01",
        createdTo: "2026-01-31",
        sortBy: "createdAt",
        order: "asc",
        page: 1,
        limit: 5,
      });
    const unassignedSearch = await request(app)
      .get("/api/tickets")
      .set("Cookie", adminCookie)
      .query({ assignedTo: "unassigned", search: "certificate" });
    const badDate = await request(app)
      .get("/api/tickets")
      .set("Cookie", adminCookie)
      .query({ createdFrom: "not-a-date" });

    expect(combined.status).toBe(200);
    expect(combined.body.data.tickets).toHaveLength(1);
    expect(combined.body.data.tickets[0]._id).toBe(janTicket.id);
    expect(unassignedSearch.status).toBe(200);
    expect(unassignedSearch.body.data.tickets).toHaveLength(1);
    expect(badDate.status).toBe(422);
  });

  it("calculates analytics metrics, average resolution hours, distributions, and handles missing resolvedAt", async () => {
    const emptyAnalytics = await request(app).get("/api/admin/analytics").set("Cookie", adminCookie);
    expect(emptyAnalytics.status).toBe(200);
    expect(emptyAnalytics.body.data.summary).toMatchObject({
      total: 0,
      open: 0,
      inProgress: 0,
      resolved: 0,
      closed: 0,
      critical: 0,
      avgResolutionHours: null,
      resolvedWithDurationCount: 0,
    });

    const owner = await createUser();
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const resolvedDate = new Date(dayAgo.getTime() + 4.5 * 60 * 60 * 1000);
    const dayKey = resolvedDate.toISOString().slice(0, 10);
    const createdDayKey = dayAgo.toISOString().slice(0, 10);
    await Ticket.create({
      title: "Resolved with timestamp",
      description: "Resolved 4.5 hours after creation.",
      category: "Software",
      priority: "Critical",
      status: "Resolved",
      createdBy: owner._id,
      resolvedAt: resolvedDate,
      createdAt: dayAgo,
      updatedAt: resolvedDate,
    });
    await Ticket.create({
      title: "Legacy resolved without resolvedAt",
      description: "Missing resolution timestamp should be excluded from average.",
      category: "Hardware",
      priority: "Low",
      status: "Resolved",
      createdBy: owner._id,
      resolvedAt: null,
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    });
    await Ticket.create({
      title: "Active assigned issue",
      description: "Currently assigned to support admin.",
      category: "Network",
      priority: "High",
      status: "In Progress",
      createdBy: owner._id,
      assignedTo: admin._id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const full = await request(app).get("/api/admin/analytics").set("Cookie", adminCookie);
    const ranged = await request(app)
      .get("/api/admin/analytics")
      .set("Cookie", adminCookie)
      .query({ createdFrom: createdDayKey, createdTo: createdDayKey });
    const badRange = await request(app)
      .get("/api/admin/analytics")
      .set("Cookie", adminCookie)
      .query({ createdFrom: "invalid" });

    expect(full.status).toBe(200);
    expect(full.body.data.summary).toMatchObject({
      total: 3,
      open: 0,
      inProgress: 1,
      resolved: 2,
      closed: 0,
      critical: 1,
      avgResolutionHours: 4.5,
      resolvedWithDurationCount: 1,
    });
    expect(full.body.data.categories).toEqual(
      expect.arrayContaining([
        { name: "Software", value: 1 },
        { name: "Hardware", value: 1 },
        { name: "Network", value: 1 },
      ]),
    );
    expect(full.body.data.resolutionsByDay).toEqual([{ date: dayKey, count: 1 }]);
    expect(full.body.data.workload).toEqual([{ name: "Admin User", count: 1 }]);
    expect(ranged.body.data.summary.total).toBe(1);
    expect(badRange.status).toBe(422);
  });

  it("enforces security headers, payload size limits, NoSQL-injection rejection, and safe regex search", async () => {
    const owner = await createUser();
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    await createTicket(owner, { title: "Normal network ticket" });

    const health = await request(app).get("/api/health");
    const nosqlLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: { $gt: "" }, password: { $gt: "" } });
    const oversized = await request(app)
      .post("/api/tickets")
      .set("Cookie", ownerCookie)
      .send({
        title: "Oversized body test",
        description: "x".repeat(25 * 1024),
        category: "Other",
      });
    const regexSearch = await request(app)
      .get("/api/tickets")
      .set("Cookie", ownerCookie)
      .query({ search: ".*+?^${}()|[]" });

    expect(health.headers["x-powered-by"]).toBeUndefined();
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(nosqlLogin.status).toBe(422);
    expect(oversized.status).toBe(413);
    expect(regexSearch.status).toBe(200);
    expect(regexSearch.body.data.tickets).toHaveLength(0);
  });
});

describe("notification workflows", () => {
  it("generates deduplicated ticket events and scopes paginated notifications to their recipient", async () => {
    const owner = await createUser({ name: "Notification Owner" });
    const firstAgent = await createUser({ name: "First Agent", role: "AGENT" });
    const secondAgent = await createUser({ name: "Second Agent", role: "AGENT" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const firstAgentCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: firstAgent.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const secondAgentCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: secondAgent.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const ticket = await createTicket(owner);

    const initialAssignment = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: firstAgent.id });
    await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: firstAgent.id });
    const reassignment = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ assignedTo: secondAgent.id });
    const statusChange = await request(app)
      .patch(`/api/tickets/${ticket.id}/status`)
      .set("Cookie", secondAgentCookie)
      .send({ status: "In Progress" });
    const comment = await request(app)
      .post(`/api/tickets/${ticket.id}/comments`)
      .set("Cookie", ownerCookie)
      .send({ content: `Please investigate this, @${secondAgent.email}` });
    const majorIncident = await request(app)
      .patch(`/api/tickets/${ticket.id}/major-incident`)
      .set("Cookie", adminCookie)
      .send({ isMajorIncident: true, reason: "Critical customer impact" });

    expect(initialAssignment.status).toBe(200);
    expect(reassignment.status).toBe(200);
    expect(statusChange.status).toBe(200);
    expect(comment.status).toBe(201);
    expect(majorIncident.status).toBe(200);
    expect(await Notification.countDocuments({ recipient: firstAgent._id, type: "ticket_assigned" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: firstAgent._id, type: "ticket_reassigned" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: secondAgent._id, type: "ticket_reassigned" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: secondAgent._id, type: "new_comment" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: secondAgent._id, type: "mention" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: owner._id, type: "ticket_status_changed" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: owner._id, type: "major_incident_declared" })).toBe(1);

    const agentFeed = await request(app).get("/api/notifications").set("Cookie", secondAgentCookie)
      .query({ page: 1, limit: 2, status: "unread" });
    expect(agentFeed.status).toBe(200);
    expect(agentFeed.body.data.notifications).toHaveLength(2);
    expect(agentFeed.body.data.unreadCount).toBe(4);
    expect(agentFeed.body.meta).toMatchObject({ page: 1, limit: 2, total: 4, pages: 2 });
    expect(agentFeed.body.data.notifications.every((entry) => entry.recipient === secondAgent.id)).toBe(true);

    const anotherUsersNotification = await Notification.findOne({ recipient: owner._id, isRead: false });
    const forbiddenRead = await request(app)
      .patch(`/api/notifications/${anotherUsersNotification.id}/read`)
      .set("Cookie", secondAgentCookie);
    const markedRead = await request(app)
      .patch(`/api/notifications/${agentFeed.body.data.notifications[0]._id}/read`)
      .set("Cookie", secondAgentCookie);
    const markedUnread = await request(app)
      .patch(`/api/notifications/${agentFeed.body.data.notifications[0]._id}/unread`)
      .set("Cookie", secondAgentCookie);
    const readAll = await request(app).patch("/api/notifications/read-all").set("Cookie", secondAgentCookie);
    const finalFeed = await request(app).get("/api/notifications").set("Cookie", secondAgentCookie);

    expect(forbiddenRead.status).toBe(404);
    expect(markedRead.body.data.notification.isRead).toBe(true);
    expect(markedUnread.body.data.notification.isRead).toBe(false);
    expect(readAll.status).toBe(200);
    expect(finalFeed.body.data.unreadCount).toBe(0);
    expect((await Notification.findById(anotherUsersNotification._id)).isRead).toBe(false);
  });
});

describe("incident management workflows", () => {
  it("derives severity from impact/urgency and blocks user manipulation of severity or escalation", async () => {
    const owner = await createUser({ name: "Incident Reporter" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];

    const created = await request(app)
      .post("/api/incidents")
      .set("Cookie", ownerCookie)
      .send({
        title: "Core auth service latency spike",
        description: "Authentication API response times jumped above 10 seconds.",
        category: "Software",
        impact: "Critical",
        urgency: "High",
        severity: "SEV-4",
      });

    expect(created.status).toBe(201);
    expect(created.body.data.ticket.priority).toBe("Critical");
    expect(created.body.data.ticket.severity).toBe("SEV-1");

    const tid = created.body.data.ticket._id;
    const [putSev, classDenied, majorDenied, escalateDenied, linkDenied] = await Promise.all([
      request(app).put(`/api/tickets/${tid}`).set("Cookie", ownerCookie).send({ severity: "SEV-4" }),
      request(app).patch(`/api/tickets/${tid}/classification`).set("Cookie", ownerCookie).send({ severity: "SEV-4" }),
      request(app).patch(`/api/tickets/${tid}/major-incident`).set("Cookie", ownerCookie).send({ isMajorIncident: true }),
      request(app).patch(`/api/tickets/${tid}/escalate`).set("Cookie", ownerCookie).send({ escalationLevel: 2, reason: "Needs tier 2" }),
      request(app).post(`/api/tickets/${tid}/related`).set("Cookie", ownerCookie).send({ relatedTicketId: tid }),
    ]);

    expect(putSev.status).toBe(403);
    expect(classDenied.status).toBe(403);
    expect(majorDenied.status).toBe(403);
    expect(escalateDenied.status).toBe(403);
    expect(linkDenied.status).toBe(403);
  });

  it("supports admin classification, major incident declaration, escalation, linking, and reopening rules", async () => {
    const owner = await createUser({ name: "Outage Reporter" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];

    const primary = await createTicket(owner, { title: "Primary database outage", priority: "Low", severity: "SEV-4" });
    const secondary = await createTicket(owner, { title: "Secondary cache timeout", priority: "Medium", severity: "SEV-3" });

    const classified = await request(app)
      .patch(`/api/tickets/${primary.id}/classification`)
      .set("Cookie", adminCookie)
      .send({ severity: "SEV-2", impact: "High", urgency: "High" });
    const declared = await request(app)
      .patch(`/api/tickets/${primary.id}/major-incident`)
      .set("Cookie", adminCookie)
      .send({ isMajorIncident: true, reason: "Multi-region customer impact" });
    const escalated = await request(app)
      .patch(`/api/tickets/${primary.id}/escalate`)
      .set("Cookie", adminCookie)
      .send({ escalationLevel: 3, reason: "Paging incident commander" });
    const selfLink = await request(app)
      .post(`/api/tickets/${primary.id}/related`)
      .set("Cookie", adminCookie)
      .send({ relatedTicketId: primary.id });
    const linked = await request(app)
      .post(`/api/tickets/${primary.id}/related`)
      .set("Cookie", adminCookie)
      .send({ relatedTicketId: secondary.id });

    const adminDashboard = await request(app).get("/api/admin/dashboard").set("Cookie", adminCookie);
    const sevSorted = await request(app)
      .get("/api/incidents")
      .set("Cookie", adminCookie)
      .query({ sortBy: "severity", order: "desc" });

    expect(classified.status).toBe(200);
    expect(classified.body.data.ticket.severity).toBe("SEV-2");
    expect(declared.status).toBe(200);
    expect(declared.body.data.ticket.isMajorIncident).toBe(true);
    expect(declared.body.data.ticket.severity).toBe("SEV-1");
    expect(declared.body.data.ticket.status).toBe("In Progress");
    expect(escalated.status).toBe(200);
    expect(escalated.body.data.ticket.escalationLevel).toBe(3);
    expect(selfLink.status).toBe(422);
    expect(linked.status).toBe(200);
    expect(linked.body.data.ticket.relatedIncidents[0]._id).toBe(secondary.id);
    expect(adminDashboard.body.data.majorIncidents).toHaveLength(1);
    expect(sevSorted.body.data.tickets.map((t) => t.severity)).toEqual(["SEV-1", "SEV-3"]);

    await request(app)
      .patch(`/api/tickets/${primary.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Resolved", resolutionDetails: "Failover completed." });
    const userReopenedResolved = await request(app)
      .post(`/api/tickets/${primary.id}/reopen`)
      .set("Cookie", ownerCookie)
      .send({ reason: "Errors resumed after failover" });

    expect(userReopenedResolved.status).toBe(200);
    expect(userReopenedResolved.body.data.ticket.status).toBe("Open");
    expect(userReopenedResolved.body.data.ticket.reopenedCount).toBe(1);

    await request(app)
      .patch(`/api/tickets/${primary.id}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Closed" });
    const userReopenClosed = await request(app)
      .post(`/api/tickets/${primary.id}/reopen`)
      .set("Cookie", ownerCookie)
      .send({ reason: "Trying to reopen closed ticket" });
    const adminReopenClosed = await request(app)
      .post(`/api/tickets/${primary.id}/reopen`)
      .set("Cookie", adminCookie)
      .send({ reason: "Post-incident review reopened" });

    expect(userReopenClosed.status).toBe(403);
    expect(adminReopenClosed.status).toBe(200);
    expect(adminReopenClosed.body.data.ticket.status).toBe("Open");

    const activity = await Activity.find({ ticket: primary.id });
    const actions = activity.map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "severity_changed",
        "major_incident_declared",
        "escalated",
        "related_linked",
        "reopened",
      ]),
    );
  });
});

describe("team and agent workflows", () => {
  it("restricts team administration and reports workload from actual tickets", async () => {
    const owner = await createUser({ name: "Team Ticket Owner" });
    const agent = await createUser({ name: "Team Agent", role: "AGENT" });
    const secondAgent = await createUser({ name: "Second Agent", role: "AGENT" });
    const ownerCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];
    const agentCookie = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: agent.email, password: "correct-horse-battery" })
    ).headers["set-cookie"];

    const deniedCreate = await request(app)
      .post("/api/teams")
      .set("Cookie", ownerCookie)
      .send({ name: "Unauthorized team" });
    const invalidMember = await request(app)
      .post("/api/teams")
      .set("Cookie", adminCookie)
      .send({ name: "Invalid roster", members: [owner.id] });
    const created = await request(app)
      .post("/api/teams")
      .set("Cookie", adminCookie)
      .send({
        name: "Network Support",
        categories: ["Network"],
        members: [agent.id],
        leader: agent.id,
        assignmentStrategy: "round_robin",
      });

    expect(deniedCreate.status).toBe(403);
    expect(invalidMember.status).toBe(422);
    expect(created.status).toBe(201);
    const teamId = created.body.data.team._id;

    const added = await request(app)
      .post(`/api/teams/${teamId}/members`)
      .set("Cookie", adminCookie)
      .send({ userId: secondAgent.id });
    const leaderChanged = await request(app)
      .patch(`/api/teams/${teamId}/leader`)
      .set("Cookie", adminCookie)
      .send({ leader: secondAgent.id });
    const removed = await request(app)
      .delete(`/api/teams/${teamId}/members/${agent.id}`)
      .set("Cookie", adminCookie);
    const disabled = await request(app)
      .put(`/api/teams/${teamId}`)
      .set("Cookie", adminCookie)
      .send({ isActive: "false", description: "Network and connectivity support" });
    const reactivated = await request(app)
      .put(`/api/teams/${teamId}`)
      .set("Cookie", adminCookie)
      .send({ isActive: true });
    expect(added.status).toBe(200);
    expect(leaderChanged.body.data.team.leader._id).toBe(secondAgent.id);
    expect(removed.body.data.team.members.map((member) => member._id)).toEqual([secondAgent.id]);
    expect(disabled.body.data.team.isActive).toBe(false);
    expect(reactivated.body.data.team.isActive).toBe(true);

    const createdAt = new Date(Date.now() - 3 * 60 * 60 * 1000);
    await Ticket.create({
      title: "Assigned active network issue",
      description: "An active ticket assigned to the team agent for workload reporting.",
      category: "Network",
      priority: "Critical",
      status: "In Progress",
      createdBy: owner._id,
      assignedTo: secondAgent._id,
      team: teamId,
      createdAt,
    });
    await Ticket.create({
      title: "Unassigned network issue",
      description: "An active team ticket that has not been assigned to an agent.",
      category: "Network",
      status: "Open",
      createdBy: owner._id,
      team: teamId,
    });
    await Ticket.create({
      title: "Resolved network issue",
      description: "A historical team ticket with a recorded resolution time.",
      category: "Network",
      status: "Resolved",
      createdBy: owner._id,
      assignedTo: secondAgent._id,
      team: teamId,
      createdAt,
      resolvedAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1000),
    });

    const workload = await request(app).get("/api/teams/workload").set("Cookie", adminCookie);
    const suggestion = await request(app)
      .get("/api/teams/suggestions")
      .set("Cookie", adminCookie)
      .query({ teamId, category: "Network" });
    const agentWorkspace = await request(app)
      .get("/api/agent/workspace")
      .set(
        "Cookie",
        (
          await request(app)
            .post("/api/auth/login")
            .send({ email: secondAgent.email, password: "correct-horse-battery" })
        ).headers["set-cookie"],
      );
    const agentWorkloadDenied = await request(app).get("/api/teams/workload").set("Cookie", agentCookie);
    const suggestionsDenied = await request(app)
      .get("/api/teams/suggestions")
      .set("Cookie", agentCookie)
      .query({ category: "Network" });
    const result = workload.body.data;
    const teamStats = result.teams.find((team) => team._id === teamId).workload;
    const agentStats = result.agents.find((person) => person._id === secondAgent.id).workload;

    expect(workload.status).toBe(200);
    expect(teamStats).toMatchObject({ activeTotal: 2, unassignedActive: 1, resolvedCount: 1, avgResolutionHours: 2 });
    expect(agentStats).toMatchObject({ activeTotal: 1, resolvedCount: 1, avgResolutionHours: 2 });
    expect(suggestion.body.data).toMatchObject({
      strategyUsed: "round_robin",
      recommended: { user: { _id: secondAgent.id } },
    });
    expect(agentWorkspace.body.data.workloadSummary).toMatchObject({ activeTotal: 1, criticalActive: 1 });
    expect(agentWorkspace.body.data.myAssignedTickets).toHaveLength(1);
    expect(agentWorkloadDenied.status).toBe(403);
    expect(suggestionsDenied.status).toBe(403);
  });

  it("rejects assignment to users outside the team and inactive teams", async () => {
    const owner = await createUser();
    const agent = await createUser({ role: "AGENT", name: "Eligible Agent" });
    const otherAgent = await createUser({ role: "AGENT", name: "Outside Agent" });
    const team = await Team.create({
      name: "Eligible Team",
      members: [agent._id],
      createdBy: admin._id,
    });
    const ticket = await createTicket(owner);
    const nonMemberAssignment = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ team: team.id, assignedTo: otherAgent.id });
    const regularUserAssignment = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ team: team.id, assignedTo: owner.id });

    team.isActive = false;
    await team.save();
    const inactiveTeamAssignment = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ team: team.id });
    team.isActive = true;
    await team.save();
    const validAssignment = await request(app)
      .patch(`/api/tickets/${ticket.id}/assign`)
      .set("Cookie", adminCookie)
      .send({ team: team.id, assignedTo: agent.id });

    expect(nonMemberAssignment.status).toBe(422);
    expect(regularUserAssignment.status).toBe(422);
    expect(inactiveTeamAssignment.status).toBe(422);
    expect(validAssignment.status).toBe(200);
    expect(validAssignment.body.data.ticket.assignedTo._id).toBe(agent.id);
    expect(validAssignment.body.data.ticket.team._id).toBe(team.id);
  });
});
