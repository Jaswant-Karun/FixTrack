process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const { SLAPolicy } = require("../models/SLAPolicy");
const { SLABreach } = require("../models/SLABreach");
const Notification = require("../models/Notification");
const Activity = require("../models/Activity");
const {
  resetSlaSeedFlag,
  calculateDueDate,
  calculateActiveElapsedMs,
  computeTicketSlaSnapshot,
  evaluateActiveTicketSlas,
} = require("../services/slaService");
const { resetSeedFlag: resetCatalogSeedFlag } = require("../services/catalogService");

let mongo;
let admin;
let adminCookie;
let member;
let memberCookie;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
  await Promise.all([SLAPolicy.syncIndexes(), SLABreach.syncIndexes()]);
}, 60000);

beforeEach(async () => {
  resetSlaSeedFlag();
  resetCatalogSeedFlag();
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
  admin = await User.create({
    name: "SLA Admin",
    email: `sla-admin-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role: "ADMIN",
  });
  member = await User.create({
    name: "SLA Member",
    email: `sla-member-${Math.random().toString(36).slice(2)}@example.com`,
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

describe("Phase 18 SLA calculations, lifecycle, and reporting", () => {
  it("calculates business-hours deadlines across weekends, pause intervals, and IANA time zones (including DST)", () => {
    const nyBusinessHours = {
      enabled: true,
      timezone: "America/New_York",
      workingDays: [1, 2, 3, 4, 5],
      startHour: 9,
      startMinute: 0,
      endHour: 17,
      endMinute: 0,
    };

    // Friday 2026-12-11 16:00 America/New_York (EST = UTC-5 -> 21:00 UTC), 120m SLA => Monday 10:00 EST (15:00 UTC)
    const fridayAfternoon = new Date("2026-12-11T21:00:00.000Z");
    const dueMonday = calculateDueDate(fridayAfternoon, 120, nyBusinessHours, []);
    expect(dueMonday.toISOString()).toBe("2026-12-14T15:00:00.000Z");

    // With a 1-hour pause on Monday 09:00-10:00 EST (14:00-15:00 UTC), due date shifts to Monday 11:00 EST (16:00 UTC)
    const dueWithPause = calculateDueDate(fridayAfternoon, 120, nyBusinessHours, [
      { pausedAt: new Date("2026-12-14T14:00:00.000Z"), resumedAt: new Date("2026-12-14T15:00:00.000Z") },
    ]);
    expect(dueWithPause.toISOString()).toBe("2026-12-14T16:00:00.000Z");

    // Active elapsed across Saturday + Sunday equals only Friday 1h + Monday 1h = 120m
    const elapsedMs = calculateActiveElapsedMs(
      fridayAfternoon,
      new Date("2026-12-14T15:00:00.000Z"),
      nyBusinessHours,
      [],
    );
    expect(elapsedMs).toBe(120 * 60 * 1000);

    // Non-hour offset timezone check: Asia/Kolkata (UTC+05:30), Mon 09:00 IST = 03:30 UTC
    const istStart = new Date("2026-12-14T03:30:00.000Z");
    const istDue = calculateDueDate(istStart, 60, {
      ...nyBusinessHours,
      timezone: "Asia/Kolkata",
    });
    expect(istDue.toISOString()).toBe("2026-12-14T04:30:00.000Z");

    // DST spring-forward weekend (2026-03-08 clocks jump 02:00 -> 03:00 in America/New_York: UTC-5 -> UTC-4)
    const preDstFriday = new Date("2026-03-06T21:00:00.000Z"); // Fri 16:00 EST
    const postDstMondayDue = calculateDueDate(preDstFriday, 120, nyBusinessHours, []);
    // Monday 2026-03-09 10:00 EDT (UTC-4) = 14:00 UTC
    expect(postDstMondayDue.toISOString()).toBe("2026-03-09T14:00:00.000Z");
  });

  it("manages configurable priority SLA policies with admin RBAC and validation", async () => {
    const listRes = await request(app).get("/api/sla/policies").set("Cookie", memberCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.policies).toHaveLength(4);

    const memberUpdate = await request(app)
      .put("/api/sla/policies/High")
      .set("Cookie", memberCookie)
      .send({ firstResponseMinutes: 30, resolutionMinutes: 180 });
    expect(memberUpdate.status).toBe(403);

    const badTz = await request(app)
      .put("/api/sla/policies/High")
      .set("Cookie", adminCookie)
      .send({
        businessHours: { enabled: true, timezone: "Invalid/Zone" },
      });
    expect(badTz.status).toBe(422);

    const invalidTarget = await request(app)
      .put("/api/sla/policies/High")
      .set("Cookie", adminCookie)
      .send({ firstResponseMinutes: 200, resolutionMinutes: 100 });
    expect(invalidTarget.status).toBe(422);

    const updated = await request(app)
      .put("/api/sla/policies/High")
      .set("Cookie", adminCookie)
      .send({
        firstResponseMinutes: 30,
        resolutionMinutes: 180,
        warningThresholdPercent: 80,
        businessHours: {
          enabled: true,
          timezone: "Asia/Kolkata",
          workingDays: [1, 2, 3, 4, 5],
          startHour: 9,
          startMinute: 0,
          endHour: 18,
          endMinute: 0,
        },
        escalationRules: {
          escalateOnWarning: true,
          warningEscalationLevel: 1,
          escalateOnBreach: true,
          breachEscalationLevel: 3,
          autoAssignAdmin: admin._id.toString(),
        },
      });

    expect(updated.status).toBe(200);
    expect(updated.body.data.policy.firstResponseMinutes).toBe(30);
    expect(updated.body.data.policy.businessHours.timezone).toBe("Asia/Kolkata");
    expect(updated.body.data.policy.escalationRules.breachEscalationLevel).toBe(3);
  });

  it("tracks first response only on admin actions and pauses Pending Approval service requests", async () => {
    const ticketRes = await request(app)
      .post("/api/tickets")
      .set("Cookie", memberCookie)
      .send({
        title: "Database connection timeouts",
        description: "Primary analytics pool failing under moderate load.",
        category: "Software",
        priority: "Critical",
      });
    expect(ticketRes.status).toBe(201);
    const ticketId = ticketRes.body.data.ticket._id;
    expect(ticketRes.body.data.ticket.slaSnapshot.response.dueAt).toBeTruthy();

    // Member comment should NOT satisfy First Response
    await request(app)
      .post(`/api/tickets/${ticketId}/comments`)
      .set("Cookie", memberCookie)
      .send({ content: "Adding extra stack trace details." });
    let fetched = await request(app).get(`/api/tickets/${ticketId}`).set("Cookie", memberCookie);
    expect(fetched.body.data.ticket.firstResponseAt).toBeNull();
    expect(fetched.body.data.ticket.slaSnapshot.response.status).toBe("On Track");

    // Admin comment DOES satisfy First Response
    await request(app)
      .post(`/api/tickets/${ticketId}/comments`)
      .set("Cookie", adminCookie)
      .send({ content: "Investigating connection pool exhaustion now." });
    fetched = await request(app).get(`/api/tickets/${ticketId}`).set("Cookie", memberCookie);
    expect(fetched.body.data.ticket.firstResponseAt).toBeTruthy();
    expect(fetched.body.data.ticket.slaSnapshot.response.status).toBe("Met");

    // Service request requiring approval starts PAUSED until approved
    const srRes = await request(app)
      .post("/api/catalog/privileged-account-access/requests")
      .set("Cookie", memberCookie)
      .send({
        customFields: {
          targetSystem: "AWS Production",
          accessLevel: "Read Only",
          duration: "30 Days",
        },
      });
    expect(srRes.status).toBe(201);
    const srId = srRes.body.data.ticket._id;
    expect(srRes.body.data.ticket.slaSnapshot.isPaused).toBe(true);
    expect(srRes.body.data.ticket.slaSnapshot.pauseReason).toBe("Pending Approval");

    const approved = await request(app)
      .patch(`/api/service-requests/${srId}/approval`)
      .set("Cookie", adminCookie)
      .send({ decision: "Approved", note: "Approved for read-only audit" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.ticket.slaSnapshot.isPaused).toBe(false);
    expect(approved.body.data.ticket.slaSnapshot.response.status).toBe("Met");
    expect(approved.body.data.ticket.slaSnapshot.resolution.dueAt).toBeTruthy();
  });

  it("handles manual SLA pause/resume and Resolved -> Closed -> Reopened budget preservation", async () => {
    await request(app)
      .put("/api/sla/policies/Critical")
      .set("Cookie", adminCookie)
      .send({ firstResponseMinutes: 15, resolutionMinutes: 60, businessHours: { enabled: false } });

    const created = await request(app)
      .post("/api/tickets")
      .set("Cookie", memberCookie)
      .send({
        title: "API gateway 502 spike",
        description: "Upstream healthchecks failing across edge region.",
        category: "Network",
        priority: "Critical",
      });
    const ticketId = created.body.data.ticket._id;

    // Manual pause & resume (admin only)
    const userPause = await request(app)
      .patch(`/api/tickets/${ticketId}/sla/pause`)
      .set("Cookie", memberCookie)
      .send({ reason: "Trying unauthorized pause" });
    expect(userPause.status).toBe(403);

    const paused = await request(app)
      .patch(`/api/tickets/${ticketId}/sla/pause`)
      .set("Cookie", adminCookie)
      .send({ reason: "Waiting on customer packet capture" });
    expect(paused.status).toBe(200);
    expect(paused.body.data.ticket.slaSnapshot.isPaused).toBe(true);
    expect(paused.body.data.ticket.slaSnapshot.resolution.dueAt).toBeNull();

    const resumed = await request(app)
      .patch(`/api/tickets/${ticketId}/sla/resume`)
      .set("Cookie", adminCookie);
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.ticket.slaSnapshot.isPaused).toBe(false);
    expect(resumed.body.data.ticket.slaSnapshot.resolution.dueAt).toBeTruthy();

    // Resolve ticket => SLA stops & evaluates as Met; Closed preserves state; Reopen resumes remaining budget
    const resolved = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Resolved", resolutionDetails: "Restarted ingress pods" });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.ticket.slaSnapshot.resolution.status).toBe("Met");

    const closed = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set("Cookie", adminCookie)
      .send({ status: "Closed" });
    expect(closed.status).toBe(200);
    expect(closed.body.data.ticket.slaSnapshot.resolution.dueAt).toBeNull();
    expect(closed.body.data.ticket.slaSnapshot.resolution.status).toBe("Met");

    // Simulate ticket created at T0, responded at T0+5m, resolved at T0+20m (leaving 40m resolution budget), then reopened later
    const t0 = new Date("2026-12-13T10:00:00.000Z");
    const tResponded = new Date(t0.getTime() + 5 * 60 * 1000);
    const tResolved = new Date(t0.getTime() + 20 * 60 * 1000);
    await Ticket.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(ticketId) },
      {
        $set: {
          createdAt: t0,
          firstResponseAt: tResponded,
          status: "Resolved",
          resolvedAt: tResolved,
          closedAt: null,
          "sla.responseBreached": false,
          "sla.responseBreachedAt": null,
          "sla.responseMet": true,
          "sla.resolutionBreached": false,
          "sla.resolutionBreachedAt": null,
          "sla.resolutionMet": true,
          "sla.pauseHistory": [{ pausedAt: tResolved, resumedAt: null, reason: "Resolved" }],
        },
      },
    );

    const reopened = await request(app)
      .post(`/api/tickets/${ticketId}/reopen`)
      .set("Cookie", memberCookie)
      .send({ reason: "Error returned after traffic ramp" });
    expect(reopened.status).toBe(200);
    expect(reopened.body.data.ticket.status).toBe("Open");
    expect(reopened.body.data.ticket.slaSnapshot.isPaused).toBe(false);
    expect(reopened.body.data.ticket.slaSnapshot.response.status).toBe("Met");
    const snapAtReopen = computeTicketSlaSnapshot(
      reopened.body.data.ticket,
      null,
      new Date(reopened.body.data.ticket.reopenedAt),
    );
    expect(Math.round(snapAtReopen.resolution.remainingMs / 60000)).toBe(40);
  });

  it("triggers warning & breach notifications, auto-escalations, breach history, and prevents duplicates", async () => {
    // Configure Critical policy with auto-escalation & auto-assignment
    await request(app)
      .put("/api/sla/policies/Critical")
      .set("Cookie", adminCookie)
      .send({
        firstResponseMinutes: 20,
        resolutionMinutes: 100,
        warningThresholdPercent: 75,
        businessHours: { enabled: false },
        escalationRules: {
          escalateOnWarning: true,
          warningEscalationLevel: 1,
          escalateOnBreach: true,
          breachEscalationLevel: 3,
          autoAssignAdmin: admin._id.toString(),
          notifyAdmins: true,
          notifyAssignee: true,
        },
      });

    const ticketRes = await request(app)
      .post("/api/tickets")
      .set("Cookie", memberCookie)
      .send({
        title: "Core auth outage",
        description: "Login requests returning 500 errors across all regions.",
        category: "Account Access",
        priority: "Critical",
      });
    const ticketId = ticketRes.body.data.ticket._id;
    const baseTime = new Date(ticketRes.body.data.ticket.createdAt);

    // Step 1: Evaluate at +16 minutes (80% of 20m First Response => Warning threshold!)
    const warnSweep = await evaluateActiveTicketSlas(new Date(baseTime.getTime() + 16 * 60 * 1000));
    expect(warnSweep.warningsTriggered).toBe(1);
    expect(warnSweep.escalationsTriggered).toBe(1);

    // Running sweep again at +17m should NOT create duplicate warning notifications
    const repeatWarnSweep = await evaluateActiveTicketSlas(new Date(baseTime.getTime() + 17 * 60 * 1000));
    expect(repeatWarnSweep.warningsTriggered).toBe(0);

    // Step 2: Evaluate at +110 minutes (both First Response & Resolution breached!)
    const breachSweep = await evaluateActiveTicketSlas(new Date(baseTime.getTime() + 110 * 60 * 1000));
    expect(breachSweep.breachesDetected).toBe(2);
    expect(breachSweep.escalationsTriggered).toBeGreaterThanOrEqual(1);

    // Repeating sweep MUST NOT duplicate breaches or notifications
    const repeatBreachSweep = await evaluateActiveTicketSlas(new Date(baseTime.getTime() + 120 * 60 * 1000));
    expect(repeatBreachSweep.breachesDetected).toBe(0);

    const updatedTicket = await Ticket.findById(ticketId);
    expect(updatedTicket.escalationLevel).toBe(3);
    expect(updatedTicket.assignedTo.toString()).toBe(admin._id.toString());
    expect(updatedTicket.sla.responseBreached).toBe(true);
    expect(updatedTicket.sla.resolutionBreached).toBe(true);

    // Exactly 1 warning + 2 breach notifications for admin (no duplicates!)
    const notifs = await Notification.find({ recipient: admin._id });
    expect(notifs.filter((n) => n.type === "sla_warning")).toHaveLength(1);
    expect(notifs.filter((n) => n.type === "sla_breach")).toHaveLength(2);

    const slaActivities = await Activity.find({ ticket: ticketId, action: { $in: ["sla_warning", "sla_breached"] } });
    expect(slaActivities).toHaveLength(3);

    // Report & Breach History + Acknowledge endpoints
    const reportRes = await request(app).get("/api/sla/report").set("Cookie", adminCookie);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.summary.activeBreachedCount).toBe(1);
    expect(reportRes.body.data.summary.unacknowledgedBreaches).toBe(2);

    const breachesRes = await request(app).get("/api/sla/breaches").set("Cookie", adminCookie);
    expect(breachesRes.status).toBe(200);
    expect(breachesRes.body.data.breaches).toHaveLength(2);

    const firstBreachId = breachesRes.body.data.breaches[0]._id;
    const ackRes = await request(app)
      .patch(`/api/sla/breaches/${firstBreachId}/acknowledge`)
      .set("Cookie", adminCookie);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.breach.acknowledged).toBe(true);

    // Non-admin blocked from SLA report & breach endpoints
    const userReport = await request(app).get("/api/sla/report").set("Cookie", memberCookie);
    expect(userReport.status).toBe(403);
  });
});
