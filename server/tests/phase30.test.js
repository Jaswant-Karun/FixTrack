process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const SavedTicketView = require("../models/SavedTicketView");
const TicketFieldConfig = require("../models/TicketFieldConfig");

let mongo;
let admin;
let adminCookie;

async function createUser(overrides = {}) {
  return User.create({
    name: overrides.name || "Phase 30 User",
    email: overrides.email || `phase30-${Math.random().toString(36).slice(2)}@example.com`,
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

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
  admin = await createUser({ role: "ADMIN", name: "Phase 30 Admin" });
  adminCookie = await loginCookie(admin);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("Phase 30 saved ticket views", () => {
  it("persists views per user, applies validation, and keeps one default view", async () => {
    const owner = await createUser();
    const otherUser = await createUser();
    const ownerCookie = await loginCookie(owner);
    const otherCookie = await loginCookie(otherUser);

    const first = await request(app)
      .post("/api/ticket-views")
      .set("Cookie", ownerCookie)
      .send({
        name: "High priority",
        filters: { category: "Hardware", priority: "High", sortBy: "priority", order: "desc", limit: 20 },
        isDefault: true,
      })
      .expect(201);
    const second = await request(app)
      .post("/api/ticket-views")
      .set("Cookie", ownerCookie)
      .send({ name: "Network queue", filters: { category: "Network" }, isDefault: true })
      .expect(201);
    const listed = await request(app).get("/api/ticket-views").set("Cookie", ownerCookie).expect(200);
    const otherViews = await request(app).get("/api/ticket-views").set("Cookie", otherCookie).expect(200);

    expect(listed.body.data.views).toHaveLength(2);
    expect(listed.body.data.views.find((view) => view._id === second.body.data.view._id).isDefault).toBe(true);
    expect(listed.body.data.views.find((view) => view._id === first.body.data.view._id).isDefault).toBe(false);
    expect(otherViews.body.data.views).toHaveLength(0);

    await request(app)
      .put(`/api/ticket-views/${first.body.data.view._id}`)
      .set("Cookie", ownerCookie)
      .send({ name: "Updated priority", filters: { status: "Open", search: "VPN" }, isDefault: true })
      .expect(200);
    expect(await SavedTicketView.countDocuments({ owner: owner._id, isDefault: true })).toBe(1);
    await request(app)
      .put(`/api/ticket-views/${first.body.data.view._id}`)
      .set("Cookie", otherCookie)
      .send({ name: "Hijacked view" })
      .expect(404);
    await request(app)
      .delete(`/api/ticket-views/${second.body.data.view._id}`)
      .set("Cookie", otherCookie)
      .expect(404);
    await request(app)
      .post("/api/ticket-views")
      .set("Cookie", ownerCookie)
      .send({ name: "Invalid", filters: { $where: "true" } })
      .expect(422);
    await request(app)
      .delete(`/api/ticket-views/${second.body.data.view._id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(await SavedTicketView.countDocuments({ owner: owner._id })).toBe(1);
  });
});

describe("Phase 30 configurable ticket fields", () => {
  it("exposes admin configuration to ticket forms and validates typed values and field names", async () => {
    const user = await createUser();
    const userCookie = await loginCookie(user);
    const fields = [
      { key: "assetTag", label: "Asset tag", type: "text", required: true, options: [] },
      { key: "purchasePrice", label: "Purchase price", type: "number", required: true, options: [] },
      { key: "issueType", label: "Issue type", type: "dropdown", required: true, options: ["Broken", "Missing"] },
      { key: "incidentDate", label: "Incident date", type: "date", required: true, options: [] },
      { key: "dataWiped", label: "Data wiped", type: "boolean", required: true, options: [] },
    ];

    await request(app)
      .put("/api/ticket-fields/Hardware")
      .set("Cookie", userCookie)
      .send({ fields })
      .expect(403);
    await request(app)
      .put("/api/ticket-fields/Hardware")
      .set("Cookie", adminCookie)
      .send({ fields })
      .expect(201);
    const config = await request(app)
      .get("/api/ticket-fields")
      .query({ category: "Hardware" })
      .set("Cookie", userCookie)
      .expect(200);
    expect(config.body.data.fields.map((field) => field.type)).toEqual([
      "text",
      "number",
      "dropdown",
      "date",
      "boolean",
    ]);

    const payload = {
      title: "Laptop replacement requested",
      description: "The existing laptop is damaged and needs a replacement.",
      category: "Hardware",
      customFields: {
        assetTag: "LT-204",
        purchasePrice: 1249.5,
        issueType: "Broken",
        incidentDate: "2026-10-14",
        dataWiped: false,
      },
    };
    const created = await request(app).post("/api/tickets").set("Cookie", userCookie).send(payload).expect(201);
    expect(created.body.data.ticket.customFields).toMatchObject(payload.customFields);
    const stored = await Ticket.findById(created.body.data.ticket._id).lean();
    expect(stored.customFields.purchasePrice).toBe(1249.5);
    expect(stored.customFields.dataWiped).toBe(false);

    await request(app)
      .post("/api/tickets")
      .set("Cookie", userCookie)
      .send({ ...payload, customFields: { ...payload.customFields, extra: "unsupported" } })
      .expect(422);
    await request(app)
      .post("/api/tickets")
      .set("Cookie", userCookie)
      .send({ ...payload, customFields: { ...payload.customFields, purchasePrice: "1249.5" } })
      .expect(422);
    await request(app)
      .post("/api/tickets")
      .set("Cookie", userCookie)
      .send({ ...payload, customFields: { ...payload.customFields, issueType: "Unknown" } })
      .expect(422);
    await request(app)
      .post("/api/tickets")
      .set("Cookie", userCookie)
      .send({ ...payload, customFields: { ...payload.customFields, incidentDate: "2026-02-31" } })
      .expect(422);
    await request(app)
      .post("/api/tickets")
      .set("Cookie", userCookie)
      .send({ ...payload, customFields: { assetTag: "LT-204" } })
      .expect(422);
    await request(app)
      .put(`/api/tickets/${created.body.data.ticket._id}`)
      .set("Cookie", userCookie)
      .send({ customFields: { assetTag: "LT-204", purchasePrice: 0, issueType: "Broken", incidentDate: "2026-10-14", dataWiped: "false" } })
      .expect(422);

    expect(await TicketFieldConfig.countDocuments({ category: "Hardware" })).toBe(1);
  });

  it("rejects malformed or duplicate field definitions", async () => {
    await request(app)
      .put("/api/ticket-fields/Hardware")
      .set("Cookie", adminCookie)
      .send({
        fields: [
          { key: "assetTag", label: "Asset tag", type: "text", required: false },
          { key: "assetTag", label: "Another tag", type: "text", required: false },
        ],
      })
      .expect(422);
    expect(await TicketFieldConfig.countDocuments()).toBe(0);
  });
});
