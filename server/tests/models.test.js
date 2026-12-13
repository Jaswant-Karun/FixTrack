const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const Comment = require("../models/Comment");
const Activity = require("../models/Activity");

let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
  await Promise.all([User.syncIndexes(), Ticket.syncIndexes(), Comment.syncIndexes(), Activity.syncIndexes()]);
}, 60000);

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
});

afterAll(async () => {
  await connectDatabase.disconnectDatabase();
  if (mongo) await mongo.stop();
});

describe("Mongoose database models & constraints", () => {
  it("defaults User role to USER, hashes password, and excludes password from queries/JSON", async () => {
    const created = await User.create({
      name: "Sam Member",
      email: "SAM.Member@Example.COM",
      password: "secure-password-123",
    });

    expect(created.role).toBe("USER");
    expect(created.email).toBe("sam.member@example.com");
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.toJSON().password).toBeUndefined();

    const queried = await User.findById(created._id);
    expect(queried.password).toBeUndefined();

    const withSecret = await User.findById(created._id).select("+password");
    expect(withSecret.password).not.toBe("secure-password-123");
    expect(await withSecret.comparePassword("secure-password-123")).toBe(true);
  });

  it("enforces User email uniqueness and schema validation", async () => {
    await User.create({
      name: "First User",
      email: "dup@example.com",
      password: "secure-password-123",
    });

    await expect(
      User.create({
        name: "Second User",
        email: "DUP@example.com",
        password: "secure-password-123",
      }),
    ).rejects.toMatchObject({ code: 11000 });

    await expect(
      User.create({
        name: "A",
        email: "not-an-email",
        password: "short",
      }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("generates unique FT-* ticket numbers and enforces Ticket enums and uniqueness", async () => {
    const owner = await User.create({
      name: "Ticket Owner",
      email: "owner@example.com",
      password: "secure-password-123",
    });

    const first = await Ticket.create({
      title: "VPN client crashes on launch",
      description: "Client exits immediately when connecting to primary gateway.",
      category: "Network",
      createdBy: owner._id,
    });
    const second = await Ticket.create({
      title: "Keyboard backlight failure",
      description: "Backlight keys do not toggle after firmware update.",
      category: "Hardware",
      priority: "Low",
      createdBy: owner._id,
    });

    expect(first.ticketNumber).toMatch(/^FT-[A-Z0-9]+-[A-F0-9]{8}$/);
    expect(second.ticketNumber).toMatch(/^FT-[A-Z0-9]+-[A-F0-9]{8}$/);
    expect(first.ticketNumber).not.toBe(second.ticketNumber);
    expect(first.status).toBe("Open");
    expect(first.priority).toBe("Medium");

    await expect(
      Ticket.create({
        ticketNumber: first.ticketNumber,
        title: "Duplicate ticket number check",
        description: "Attempting to reuse an existing ticket number.",
        category: "Other",
        createdBy: owner._id,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    await expect(
      Ticket.create({
        title: "No",
        description: "too short",
        category: "InvalidCategory",
        priority: "InvalidPriority",
        createdBy: owner._id,
      }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("validates Comment and Activity references, enums, and timestamps", async () => {
    const user = await User.create({
      name: "Audit Actor",
      email: "actor@example.com",
      password: "secure-password-123",
    });
    const ticket = await Ticket.create({
      title: "Email sync paused",
      description: "Inbox has not synchronized since yesterday afternoon.",
      category: "Software",
      createdBy: user._id,
    });

    const comment = await Comment.create({
      ticket: ticket._id,
      author: user._id,
      content: "Restarting the profile temporarily restored sync.",
    });
    const activity = await Activity.create({
      ticket: ticket._id,
      performedBy: user._id,
      action: "created",
      newValue: ticket.ticketNumber,
    });

    expect(comment.createdAt).toBeInstanceOf(Date);
    expect(activity.createdAt).toBeInstanceOf(Date);

    await expect(
      Comment.create({ ticket: ticket._id, author: user._id, content: "   " }),
    ).rejects.toMatchObject({ name: "ValidationError" });

    await expect(
      Activity.create({ ticket: ticket._id, performedBy: user._id, action: "invalid_action" }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });
});
