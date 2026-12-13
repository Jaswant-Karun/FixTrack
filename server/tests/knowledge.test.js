process.env.JWT_SECRET = "test-only-signing-secret-with-enough-length";
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const connectDatabase = require("../config/db");
const User = require("../models/User");
const KnowledgeArticle = require("../models/KnowledgeArticle");
const ArticleFeedback = require("../models/ArticleFeedback");
const { Ticket } = require("../models/Ticket");

let mongo;
let admin;
let adminCookie;
let agent;
let agentCookie;
let member;
let memberCookie;

async function createAccount(role) {
  const account = await User.create({
    name: `${role} Knowledge User`,
    email: `${role.toLowerCase()}-${Math.random().toString(36).slice(2)}@example.com`,
    password: "correct-horse-battery",
    role,
  });
  const login = await request(app).post("/api/auth/login").send({
    email: account.email,
    password: "correct-horse-battery",
  });
  return { account, cookie: login.headers["set-cookie"] };
}

async function createArticle(overrides = {}) {
  return KnowledgeArticle.create({
    title: overrides.title || "Connect to the company VPN",
    slug: overrides.slug || `connect-company-vpn-${Math.random().toString(36).slice(2, 8)}`,
    summary: overrides.summary || "Steps for securely connecting to the company network.",
    content: overrides.content || "Install the supported VPN client, sign in with your company account, and select the nearest region.",
    category: overrides.category || "Network",
    tags: overrides.tags || ["vpn", "remote-access"],
    status: overrides.status || "Published",
    author: overrides.author || agent._id,
    updatedBy: overrides.updatedBy || agent._id,
    publishedAt: overrides.status === "Draft" ? null : new Date(),
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await connectDatabase(mongo.getUri());
}, 60000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  [admin, agent, member] = await Promise.all([
    createAccount("ADMIN"),
    createAccount("AGENT"),
    createAccount("USER"),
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

describe("knowledge base", () => {
  it("links published knowledge articles to accessible tickets with staff-only changes", async () => {
    const article = await createArticle({ slug: "network-recovery-guide" });
    const draft = await createArticle({ slug: "draft-network-recovery", status: "Draft" });
    const ticket = await Ticket.create({
      title: "Office Wi-Fi keeps disconnecting",
      description: "The laptop repeatedly disconnects from the office wireless network.",
      category: "Network",
      createdBy: member._id,
    });

    const deniedLink = await request(app)
      .post(`/api/tickets/${ticket._id}/knowledge-articles`)
      .set("Cookie", memberCookie)
      .send({ articleId: article._id });
    expect(deniedLink.status).toBe(403);

    const linked = await request(app)
      .post(`/api/tickets/${ticket._id}/knowledge-articles`)
      .set("Cookie", adminCookie)
      .send({ articleId: article._id });
    expect(linked.status, JSON.stringify(linked.body)).toBe(201);
    expect(linked.body.data.ticket.knowledgeArticles.map((item) => item._id)).toContain(article._id.toString());

    const memberTicket = await request(app)
      .get(`/api/tickets/${ticket._id}`)
      .set("Cookie", memberCookie);
    expect(memberTicket.status).toBe(200);
    expect(memberTicket.body.data.ticket.knowledgeArticles.map((item) => item.slug)).toContain(article.slug);

    const duplicateLink = await request(app)
      .post(`/api/tickets/${ticket._id}/knowledge-articles`)
      .set("Cookie", adminCookie)
      .send({ articleId: article._id });
    expect(duplicateLink.status).toBe(409);

    const draftLink = await request(app)
      .post(`/api/tickets/${ticket._id}/knowledge-articles`)
      .set("Cookie", adminCookie)
      .send({ articleId: draft._id });
    expect(draftLink.status).toBe(422);

    const unlinked = await request(app)
      .delete(`/api/tickets/${ticket._id}/knowledge-articles/${article._id}`)
      .set("Cookie", adminCookie);
    expect(unlinked.status).toBe(200);
    const stored = await Ticket.findById(ticket._id);
    expect(stored.knowledgeArticles).toHaveLength(0);
  });

  it("serves only published articles publicly and searches real article content safely", async () => {
    const published = await createArticle({ title: "VPN access setup guide", slug: "vpn-access-setup" });
    await createArticle({ title: "Draft VPN troubleshooting", slug: "draft-vpn-troubleshooting", status: "Draft" });

    const all = await request(app).get("/api/knowledge/articles");
    const searched = await request(app).get("/api/knowledge/articles").query({ search: "VPN access" });
    const unsafeSearch = await request(app).get("/api/knowledge/articles").query({ search: "[" });
    const draft = await request(app).get("/api/knowledge/articles/draft-vpn-troubleshooting");
    const categories = await request(app).get("/api/knowledge/categories");

    expect(all.status).toBe(200);
    expect(all.body.data.articles.map((item) => item._id)).toContain(published._id.toString());
    expect(all.body.data.articles.some((item) => item.slug === "draft-vpn-troubleshooting")).toBe(false);
    expect(searched.body.data.articles.map((item) => item.slug)).toContain("vpn-access-setup");
    expect(unsafeSearch.status).toBe(200);
    expect(unsafeSearch.body.data.articles).toHaveLength(0);
    expect(draft.status).toBe(404);
    expect(categories.body.data.categories).toEqual(["Network"]);
  });

  it("restricts article management to staff and allows staff to draft, edit, and publish", async () => {
    const payload = {
      title: "Reset an account password",
      summary: "Steps to safely reset your organization password.",
      content: "Open the account recovery page, verify your identity, and choose a new password.",
      category: "Account Access",
      tags: ["password", "account"],
    };
    const deniedCreate = await request(app).post("/api/knowledge/articles").set("Cookie", memberCookie).send(payload);
    expect(deniedCreate.status).toBe(403);

    const created = await request(app).post("/api/knowledge/articles").set("Cookie", agentCookie).send(payload);
    expect(created.status).toBe(201);
    expect(created.body.data.article.status).toBe("Draft");
    expect(created.body.data.article.author.toString()).toBe(agent._id.toString());

    const deniedRead = await request(app)
      .get(`/api/knowledge/manage/articles/${created.body.data.article._id}`)
      .set("Cookie", memberCookie);
    expect(deniedRead.status).toBe(403);

    const edited = await request(app)
      .patch(`/api/knowledge/articles/${created.body.data.article._id}`)
      .set("Cookie", agentCookie)
      .send({ status: "Published", summary: "Updated steps to safely reset your organization password." });
    expect(edited.status).toBe(200);
    expect(edited.body.data.article.status).toBe("Published");
    expect(edited.body.data.article.publishedAt).toBeTruthy();

    const publicRead = await request(app).get(`/api/knowledge/articles/${created.body.data.article.slug}`);
    expect(publicRead.status).toBe(200);
    expect(publicRead.body.data.article.summary).toBe("Updated steps to safely reset your organization password.");
  });

  it("provides related articles and stores one changeable rating per signed-in user", async () => {
    const article = await createArticle({ slug: "wifi-guide", category: "Network", tags: ["wifi"] });
    const related = await createArticle({ slug: "wifi-router-guide", category: "Network", tags: ["router"] });
    await createArticle({ slug: "password-guide", category: "Account Access", tags: ["password"] });

    const detail = await request(app).get(`/api/knowledge/articles/${article.slug}`);
    expect(detail.body.data.related.map((item) => item._id)).toContain(related._id.toString());

    const firstVote = await request(app)
      .post(`/api/knowledge/articles/${article._id}/feedback`)
      .set("Cookie", memberCookie)
      .send({ helpful: true });
    const changedVote = await request(app)
      .post(`/api/knowledge/articles/${article._id}/feedback`)
      .set("Cookie", memberCookie)
      .send({ helpful: false });

    expect(firstVote.status).toBe(200);
    expect(changedVote.body.data.counts).toEqual({ helpful: 0, notHelpful: 1 });
    expect(await ArticleFeedback.countDocuments({ article: article._id, user: member._id })).toBe(1);
    expect((await request(app).get(`/api/knowledge/articles/${article.slug}`)).body.data.article.feedback).toEqual({
      helpful: 0,
      notHelpful: 1,
    });
  });
});
