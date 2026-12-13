process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const Activity = require("../models/Activity");
const Notification = require("../models/Notification");
const { Ticket } = require("../models/Ticket");
const { resetSeedFlag } = require("../services/catalogService");

let mongo;
let admin;
let adminCookie;
let member;
let memberCookie;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  resetSeedFlag();
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
  admin = await User.create({
    name: "Catalog Admin",
    email: `admin-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role: "ADMIN",
  });
  member = await User.create({
    name: "Catalog Requester",
    email: `member-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role: "USER",
  });
  adminCookie = (
    await request(app).post("/api/auth/login").send({ email: admin.email, password: "correct-horse-battery" })
  ).headers["set-cookie"];
  memberCookie = (
    await request(app).post("/api/auth/login").send({ email: member.email, password: "correct-horse-battery" })
  ).headers["set-cookie"];
});

afterAll(async () => {
  await connectDatabase.disconnectDatabase();
  if (mongo) await mongo.stop();
});

describe("service request catalog & approval workflows", () => {
  it("requires service requests to use the catalog approval flow", async () => {
    const response = await request(app)
      .post("/api/tickets")
      .set("Cookie", memberCookie)
      .send({
        type: "Service Request",
        title: "Request privileged access",
        description: "Please grant access to the finance system.",
        category: "Account Access",
      });

    expect(response.status).toBe(422);
    expect(response.body.error.details[0].message).toContain("service catalog");
    expect(await Ticket.countDocuments({ type: "Service Request" })).toBe(0);
  });

  it("lists all 7 catalog categories with search and filtering", async () => {
    const all = await request(app).get("/api/catalog").set("Cookie", memberCookie);
    const filtered = await request(app)
      .get("/api/catalog")
      .set("Cookie", memberCookie)
      .query({ category: "Account access" });
    const searched = await request(app)
      .get("/api/catalog")
      .set("Cookie", memberCookie)
      .query({ search: "VPN" });

    expect(all.status).toBe(200);
    expect(all.body.data.items.length).toBeGreaterThanOrEqual(7);
    expect(filtered.body.data.items.every((item) => item.category === "Account access")).toBe(true);
    expect(searched.body.data.items.some((item) => item.title.includes("VPN"))).toBe(true);
  });

  it("validates configurable custom fields, submits requests, notifies admins, and enforces approval RBAC", async () => {
    const invalidSubmit = await request(app)
      .post("/api/catalog/privileged-account-access/requests")
      .set("Cookie", memberCookie)
      .send({ customFields: {} });

    expect(invalidSubmit.status).toBe(422);
    expect(invalidSubmit.body.error.details.length).toBeGreaterThan(0);

    const submitted = await request(app)
      .post("/api/catalog/privileged-account-access/requests")
      .set("Cookie", memberCookie)
      .send({
        title: "Need AWS ReadOnly console access",
        description: "Need read-only access to inspect staging billing alerts.",
        customFields: {
          targetSystem: "AWS Console",
          accessLevel: "Read Only",
          duration: "90 Days",
        },
      });

    expect(submitted.status).toBe(201);
    const reqId = submitted.body.data.ticket._id;
    expect(submitted.body.data.ticket.type).toBe("Service Request");
    expect(submitted.body.data.ticket.approvalStatus).toBe("Pending Approval");
    const pendingTicket = await Ticket.findById(reqId);
    expect(pendingTicket.sla.policyName).toBeTruthy();
    expect(pendingTicket.sla.isPaused).toBe(true);

    const adminNotifications = await request(app).get("/api/notifications").set("Cookie", adminCookie);
    expect(adminNotifications.body.data.unreadCount).toBe(1);

    const userApproveAttempt = await request(app)
      .patch(`/api/service-requests/${reqId}/approval`)
      .set("Cookie", memberCookie)
      .send({ decision: "Approved" });
    expect(userApproveAttempt.status).toBe(403);

    const approved = await request(app)
      .patch(`/api/service-requests/${reqId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Approved", note: "Approved for 90 days" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.ticket.approvalStatus).toBe("Approved");
    expect(approved.body.data.ticket.status).toBe("In Progress");
    const approvedTicket = await Ticket.findById(reqId);
    expect(approvedTicket.sla.policyName).toBeTruthy();
    expect(approvedTicket.sla.isPaused).toBe(false);

    const memberNotif = await request(app).get("/api/notifications").set("Cookie", memberCookie);
    expect(memberNotif.body.data.unreadCount).toBe(2);
    expect(memberNotif.body.data.notifications.map((item) => item.type)).toEqual(
      expect.arrayContaining(["request_approved", "ticket_status_changed"]),
    );

    const activity = await Activity.find({ ticket: reqId });
    expect(activity.map((a) => a.action)).toEqual(
      expect.arrayContaining(["service_requested", "approval_requested", "approved"]),
    );
  });

  it("handles rejection with required note, cancellation, and admin-only catalog creation", async () => {
    const userCatalogCreate = await request(app)
      .post("/api/catalog")
      .set("Cookie", memberCookie)
      .send({
        title: "Unauthorized service",
        description: "Ordinary users cannot add catalog items.",
        category: "Hardware",
      });
    expect(userCatalogCreate.status).toBe(403);

    const submitted = await request(app)
      .post("/api/catalog/corporate-vpn-network-access/requests")
      .set("Cookie", memberCookie)
      .send({
        customFields: { accessType: "Remote VPN", managerName: "Morgan Lead" },
      });
    const reqId = submitted.body.data.ticket._id;

    const missingRejectNote = await request(app)
      .patch(`/api/service-requests/${reqId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Rejected", note: "" });
    expect(missingRejectNote.status).toBe(422);

    const rejected = await request(app)
      .patch(`/api/service-requests/${reqId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Rejected", note: "Missing manager email confirmation" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.ticket.approvalStatus).toBe("Rejected");
    expect(rejected.body.data.ticket.status).toBe("Closed");

    const standardReq = await request(app)
      .post("/api/catalog/shared-mailbox-email-services/requests")
      .set("Cookie", memberCookie)
      .send({
        customFields: { mailboxAddress: "ops@company.com", members: "a@company.com" },
      });
    expect(standardReq.body.data.ticket.approvalStatus).toBe("Not Required");
      const standardTicket = await Ticket.findById(standardReq.body.data.ticket._id);
      expect(standardTicket.sla.policyName).toBeTruthy();
      expect(standardTicket.sla.resolutionDueAt).toBeInstanceOf(Date);

    const cancelled = await request(app)
      .delete(`/api/tickets/${standardReq.body.data.ticket._id}`)
      .set("Cookie", memberCookie);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.ticket.status).toBe("Cancelled");

    const readAll = await request(app).patch("/api/notifications/read-all").set("Cookie", memberCookie);
    expect(readAll.status).toBe(200);
    expect(await Notification.countDocuments({ recipient: member._id, isRead: false })).toBe(0);
  });
});
