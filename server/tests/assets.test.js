process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Asset } = require("../models/Asset");
const AssetHistory = require("../models/AssetHistory");
const { Ticket } = require("../models/Ticket");

let mongo;
let admin;
let adminCookie;
let agent;
let agentCookie;
let member;
let memberCookie;
let outsider;
let outsiderCookie;

async function createAccount(role, label = role) {
  const account = await User.create({
    name: `${label} Asset User`,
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

const assetPayload = (overrides = {}) => ({
  assetTag: "it-lt-104",
  name: "Support team laptop",
  assetType: "Laptop",
  category: "End-user hardware",
  serialNumber: "SN-104-A",
  manufacturer: "Example Devices",
  model: "Notebook 14",
  purchaseDate: "2025-01-15",
  warrantyExpiration: "2027-01-15",
  ...overrides,
});

async function createAsset(cookie, overrides = {}) {
  return request(app).post("/api/assets").set("Cookie", cookie).send(assetPayload(overrides));
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  [admin, agent, member, outsider] = await Promise.all([
    createAccount("ADMIN", "admin"),
    createAccount("AGENT", "agent"),
    createAccount("USER", "member"),
    createAccount("USER", "outsider"),
  ]);
  adminCookie = admin.cookie;
  agentCookie = agent.cookie;
  memberCookie = member.cookie;
  outsiderCookie = outsider.cookie;
  admin = admin.account;
  agent = agent.account;
  member = member.account;
  outsider = outsider.account;
});

afterAll(async () => {
  await connectDatabase.disconnectDatabase();
  if (mongo) await mongo.stop();
});

describe("IT asset inventory", () => {
  it("creates and searches real asset records and denies user-side management", async () => {
    const empty = await request(app).get("/api/assets").set("Cookie", agentCookie);
    expect(empty.status).toBe(200);
    expect(empty.body.data.assets).toHaveLength(0);

    const denied = await createAsset(memberCookie);
    expect(denied.status).toBe(403);

    const created = await createAsset(agentCookie);
    expect(created.status).toBe(201);
    expect(created.body.data.asset.assetTag).toBe("IT-LT-104");
    expect(created.body.data.asset.status).toBe("Available");

    const search = await request(app)
      .get("/api/assets")
      .set("Cookie", adminCookie)
      .query({ search: "SN-104-A", assetType: "Laptop", status: "Available" });
    expect(search.status).toBe(200);
    expect(search.body.data.assets.map((item) => item._id)).toContain(created.body.data.asset._id);

    const duplicateTag = await createAsset(adminCookie);
    expect(duplicateTag.status).toBe(409);

    const forbiddenUpdate = await request(app)
      .patch(`/api/assets/${created.body.data.asset._id}`)
      .set("Cookie", memberCookie)
      .send({ name: "Unauthorized update" });
    expect(forbiddenUpdate.status).toBe(403);
  });

  it("assigns only to existing accounts, scopes user visibility, and links authorized tickets", async () => {
    const created = await createAsset(adminCookie);
    const assetId = created.body.data.asset._id;

    const invalidAssignment = await request(app)
      .patch(`/api/assets/${assetId}/assignment`)
      .set("Cookie", adminCookie)
      .send({ assignedUser: new mongoose.Types.ObjectId().toString() });
    expect(invalidAssignment.status).toBe(422);

    const assigned = await request(app)
      .patch(`/api/assets/${assetId}/assignment`)
      .set("Cookie", adminCookie)
      .send({ assignedUser: member._id.toString() });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.asset.status).toBe("Assigned");

    const memberAssets = await request(app).get("/api/assets").set("Cookie", memberCookie);
    const outsiderAssets = await request(app).get("/api/assets").set("Cookie", outsiderCookie);
    expect(memberAssets.body.data.assets).toHaveLength(1);
    expect(outsiderAssets.body.data.assets).toHaveLength(0);

    const ticket = await request(app)
      .post("/api/tickets")
      .set("Cookie", memberCookie)
      .send({
        title: "Laptop display does not turn on",
        description: "The screen remains black after I wake the laptop from sleep.",
        category: "Hardware",
        assetId,
      });
    expect(ticket.status).toBe(201);
    expect(ticket.body.data.ticket.asset.assetTag).toBe("IT-LT-104");

    const invalidTicketLink = await request(app)
      .post("/api/tickets")
      .set("Cookie", outsiderCookie)
      .send({
        title: "Laptop display does not turn on",
        description: "The screen remains black after I wake the laptop from sleep.",
        category: "Hardware",
        assetId,
      });
    expect(invalidTicketLink.status).toBe(422);

    const assetDetails = await request(app).get(`/api/assets/${assetId}`).set("Cookie", memberCookie);
    expect(assetDetails.status).toBe(200);
    expect(assetDetails.body.data.tickets.map((item) => item._id)).toContain(ticket.body.data.ticket._id);

    const hiddenDetails = await request(app).get(`/api/assets/${assetId}`).set("Cookie", outsiderCookie);
    expect(hiddenDetails.status).toBe(404);
    const userHistory = await request(app).get(`/api/assets/${assetId}/history`).set("Cookie", memberCookie);
    expect(userHistory.status).toBe(403);

    const unassigned = await request(app)
      .patch(`/api/assets/${assetId}/assignment`)
      .set("Cookie", adminCookie)
      .send({ assignedUser: null });
    expect(unassigned.body.data.asset.status).toBe("Available");
    const history = await request(app).get(`/api/assets/${assetId}/history`).set("Cookie", agentCookie);
    expect(history.body.data.history.map((item) => item.action)).toEqual(
      expect.arrayContaining(["created", "assigned", "unassigned"]),
    );
    expect(await Ticket.countDocuments({ asset: assetId })).toBe(1);
  });

  it("tracks maintenance and returns actual expired and upcoming warranty records", async () => {
    const expired = await createAsset(agentCookie, {
      assetTag: "it-mon-201",
      name: "Conference monitor",
      assetType: "Monitor",
      category: "Meeting room",
      warrantyExpiration: "2026-01-01",
    });
    const upcoming = await createAsset(agentCookie, {
      assetTag: "it-prn-202",
      name: "Office printer",
      assetType: "Printer",
      category: "Shared equipment",
      warrantyExpiration: new Date(Date.now() + 10 * 86400000).toISOString(),
    });

    const maintenance = await request(app)
      .post(`/api/assets/${expired.body.data.asset._id}/maintenance`)
      .set("Cookie", agentCookie)
      .send({
        maintenanceType: "Printer service",
        notes: "Cleaned the rollers and replaced the worn feed pad.",
        maintenanceDate: "2026-11-20",
      });
    expect(maintenance.status).toBe(201);

    const alerts = await request(app).get("/api/assets/warranty-alerts").set("Cookie", adminCookie);
    expect(alerts.status).toBe(200);
    expect(alerts.body.data.assets.map((asset) => asset._id)).toEqual(
      expect.arrayContaining([expired.body.data.asset._id, upcoming.body.data.asset._id]),
    );

    const history = await request(app)
      .get(`/api/assets/${expired.body.data.asset._id}/history`)
      .set("Cookie", adminCookie);
    expect(history.body.data.history[0].action).toBe("maintenance_logged");
    expect(history.body.data.history[0].maintenanceType).toBe("Printer service");

    const partialUpdate = await request(app)
      .patch(`/api/assets/${upcoming.body.data.asset._id}`)
      .set("Cookie", adminCookie)
      .send({ name: "Office printer replacement" });
    expect(partialUpdate.status).toBe(200);
    expect(partialUpdate.body.data.asset.warrantyExpiration).toBe(upcoming.body.data.asset.warrantyExpiration);
  });
});
