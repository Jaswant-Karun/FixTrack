process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const { Asset } = require("../models/Asset");
const { Team } = require("../models/Team");
const Feedback = require("../models/Feedback");
const { reportTypes } = require("../controllers/reportController");

let mongo;
let admin;
let adminCookie;

async function createUser(overrides = {}) {
  return User.create({
    name: overrides.name || "Report User",
    email: overrides.email || `report-${Math.random().toString(36).slice(2)}@example.com`,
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
    title: "Office access issue",
    description: "The user cannot access the office network service.",
    category: "Network",
    type: "Incident",
    priority: "Medium",
    status: "Open",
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
  admin = await createUser({ name: "Report Admin", role: "ADMIN" });
  adminCookie = await login(admin);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

async function seedReportingRecords() {
  const agent = await createUser({ name: "Report Agent", role: "AGENT" });
  const requester = await createUser({ name: "Report Requester" });
  const team = await Team.create({ name: "Network Response", members: [agent._id], leader: agent._id });
  const start = new Date("2026-06-10T10:00:00.000Z");
  const resolvedShort = await createTicket(requester, {
    title: '=HYPERLINK("https://example.test","open")',
    category: "Network",
    priority: "Critical",
    status: "Resolved",
    type: "Incident",
    createdAt: start,
    resolvedAt: new Date(start.getTime() + 2 * 60 * 60 * 1000),
    team: team._id,
    assignedTo: agent._id,
    isMajorIncident: true,
    sla: {
      responseMet: true,
      responseBreached: false,
      resolutionMet: false,
      resolutionBreached: true,
    },
  });
  const active = await createTicket(requester, {
    title: "Service catalog access",
    category: "Software",
    priority: "Low",
    status: "Open",
    type: "Service Request",
    createdAt: new Date("2026-06-11T09:00:00.000Z"),
    team: team._id,
    assignedTo: agent._id,
  });
  const resolvedLong = await createTicket(requester, {
    title: "Monitor connection lost",
    category: "Hardware",
    priority: "High",
    status: "Closed",
    type: "Incident",
    createdAt: new Date("2026-06-12T08:00:00.000Z"),
    resolvedAt: new Date("2026-06-12T12:00:00.000Z"),
    assignedTo: null,
    sla: {
      responseMet: false,
      responseBreached: true,
      resolutionMet: true,
      resolutionBreached: false,
    },
  });
  const outOfRange = await createTicket(requester, {
    title: "Later incident",
    createdAt: new Date("2026-07-01T10:00:00.000Z"),
  });

  await Feedback.create({
    ticket: resolvedShort._id,
    submittedBy: requester._id,
    agent: agent._id,
    rating: 5,
    comment: "\t=1+1",
    submittedAt: new Date("2026-06-12T14:00:00.000Z"),
  });
  await Asset.create({
    assetTag: "=ASSET-1",
    name: '=HYPERLINK("https://example.test","open")',
    assetType: "Laptop",
    category: "End-user hardware",
    serialNumber: "SN-1",
    manufacturer: "Example Corp",
    model: "Notebook 1",
    status: "Assigned",
    assignedUser: requester._id,
    createdBy: admin._id,
    updatedBy: admin._id,
    createdAt: new Date("2026-06-11T12:00:00.000Z"),
  });
  await Asset.create({
    assetTag: "FT-OLD-1",
    name: "Older desktop",
    assetType: "Desktop",
    category: "End-user hardware",
    status: "Available",
    createdBy: admin._id,
    updatedBy: admin._id,
    createdAt: new Date("2026-05-01T12:00:00.000Z"),
  });

  return { agent, requester, team, resolvedShort, active, resolvedLong, outOfRange };
}

describe("advanced administrative reports", () => {
  it("aggregates ticket, SLA, satisfaction, workload, incident, and asset data from MongoDB", async () => {
    const { agent, team } = await seedReportingRecords();
    const response = await request(app)
      .get("/api/admin/reports")
      .set("Cookie", adminCookie)
      .query({ from: "2026-06-10", to: "2026-06-12" });

    expect(response.status).toBe(200);
    const { data } = response.body;
    expect(data.summary).toMatchObject({
      ticketsCreated: 3,
      ticketsResolved: 2,
      activeTickets: 1,
      unassignedActiveTickets: 0,
      averageResolutionHours: 3,
      slaComplianceRate: 50,
      slaMeasuredOutcomes: 4,
      satisfactionResponses: 1,
      averageSatisfaction: 5,
      assetsTracked: 1,
    });
    expect(data.ticketVolume.reduce((sum, item) => sum + item.count, 0)).toBe(3);
    expect(data.resolutionPerformance.summary).toEqual({ count: 2, averageHours: 3 });
    expect(data.slaCompliance.summary).toMatchObject({
      responseMeasured: 2,
      responseMet: 1,
      responseBreached: 1,
      resolutionMeasured: 2,
      resolutionMet: 1,
      resolutionBreached: 1,
      compliance: 50,
    });
    expect(data.slaCompliance.byPriority.map((row) => row.priority)).toEqual(["Critical", "High"]);
    expect(data.priorityDistribution).toEqual([
      { priority: "Critical", count: 1 },
      { priority: "High", count: 1 },
      { priority: "Low", count: 1 },
    ]);
    expect(data.categoryDistribution).toHaveLength(3);
    expect(data.teamWorkload).toEqual([
      expect.objectContaining({ teamId: team.id, teamName: "Network Response", activeTickets: 1 }),
    ]);
    expect(data.agentWorkload).toEqual([
      expect.objectContaining({ agentId: agent.id, agentName: "Report Agent", activeTickets: 1 }),
    ]);
    expect(data.customerSatisfaction).toMatchObject({
      summary: { count: 1, averageRating: 5 },
      distribution: [{ rating: 5, count: 1 }],
    });
    expect(data.incidentTrends.reduce((sum, item) => sum + item.incidents, 0)).toBe(2);
    expect(data.assetInventory).toMatchObject({
      total: 1,
      byType: [{ assetType: "Laptop", count: 1 }],
      byStatus: [{ status: "Assigned", count: 1 }],
    });
  });

  it("applies validated filters and restricts reports to administrators", async () => {
    const { requester } = await seedReportingRecords();
    const userCookie = await login(requester);
    const filtered = await request(app)
      .get("/api/admin/reports")
      .set("Cookie", adminCookie)
      .query({ from: "2026-06-10", to: "2026-06-12", category: "Network", priority: "Critical" });
    const reversedDates = await request(app)
      .get("/api/admin/reports")
      .set("Cookie", adminCookie)
      .query({ from: "2026-06-12", to: "2026-06-10" });
    const forbidden = await request(app).get("/api/admin/reports").set("Cookie", userCookie);
    const forbiddenExport = await request(app)
      .get("/api/admin/reports/export")
      .set("Cookie", userCookie)
      .query({ report: "ticket-volume" });

    expect(filtered.status).toBe(200);
    expect(filtered.body.data.summary.ticketsCreated).toBe(1);
    expect(filtered.body.data.priorityDistribution).toEqual([{ priority: "Critical", count: 1 }]);
    expect(reversedDates.status).toBe(422);
    expect(forbidden.status).toBe(403);
    expect(forbiddenExport.status).toBe(403);
  });

  it("streams each report CSV from its matching database query and neutralizes spreadsheet formulas", async () => {
    await seedReportingRecords();
    for (const report of reportTypes) {
      const response = await request(app)
        .get("/api/admin/reports/export")
        .set("Cookie", adminCookie)
        .query({ report, from: "2026-06-10", to: "2026-06-12" });
      expect(response.status, report).toBe(200);
      expect(response.headers["content-type"], report).toMatch(/text\/csv/);
      expect(response.text.split("\r\n")[0], report).toContain('"');
    }

    const assetsResponse = await request(app)
      .get("/api/admin/reports/export")
      .set("Cookie", adminCookie)
      .query({ report: "asset-inventory", from: "2026-06-10", to: "2026-06-12" });
    const volumeResponse = await request(app)
      .get("/api/admin/reports/export")
      .set("Cookie", adminCookie)
      .query({ report: "ticket-volume", from: "2026-06-10", to: "2026-06-12" });
    const feedbackResponse = await request(app)
      .get("/api/admin/reports/export")
      .set("Cookie", adminCookie)
      .query({ report: "customer-satisfaction", from: "2026-06-10", to: "2026-06-12" });
    const actualAssets = await Asset.countDocuments({
      createdAt: {
        $gte: new Date("2026-06-10T00:00:00.000Z"),
        $lte: new Date("2026-06-12T23:59:59.999Z"),
      },
    });
    const actualVolume = await Ticket.aggregate([
      {
        $match: {
          createdAt: {
            $gte: new Date("2026-06-10T00:00:00.000Z"),
            $lte: new Date("2026-06-12T23:59:59.999Z"),
          },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const exportedVolume = volumeResponse.text
      .split("\r\n")
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [, period, count] = line.match(/^"([^"]+)","(\d+)"$/);
        return { period, count: Number(count) };
      });

    expect(assetsResponse.text).toContain("\"'=ASSET-1\"");
    expect(assetsResponse.text).toContain("\"'=HYPERLINK(\"\"https://example.test\"\",\"\"open\"\")\"");
    expect(assetsResponse.text.split("\r\n").filter(Boolean)).toHaveLength(actualAssets + 1);
    expect(exportedVolume).toEqual(actualVolume.map((row) => ({ period: row._id, count: row.count })));
    expect(feedbackResponse.text).toContain("\"'=1+1\"");
  });
});
