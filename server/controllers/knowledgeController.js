const KnowledgeArticle = require("../models/KnowledgeArticle");
const ArticleFeedback = require("../models/ArticleFeedback");
const { sendSuccess } = require("../utils/responses");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const searchConditions = (value) =>
  value.trim().split(/\s+/).slice(0, 8).map((term) => {
    const expression = new RegExp(escapeRegex(term), "i");
    return { $or: [{ title: expression }, { summary: expression }, { content: expression }, { tags: expression }] };
  });

function articleFields(body) {
  const fields = {
    title: body.title,
    summary: body.summary,
    content: body.content,
    category: body.category,
    tags: body.tags || [],
  };
  if (body.status !== undefined) fields.status = body.status;
  return fields;
}

function slugBase(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 150) || "article";
}

async function feedbackCounts(articleIds) {
  const grouped = await ArticleFeedback.aggregate([
    { $match: { article: { $in: articleIds } } },
    { $group: { _id: { article: "$article", helpful: "$helpful" }, count: { $sum: 1 } } },
  ]);
  return grouped.reduce((counts, row) => {
    const key = row._id.article.toString();
    counts[key] ||= { helpful: 0, notHelpful: 0 };
    counts[key][row._id.helpful ? "helpful" : "notHelpful"] = row.count;
    return counts;
  }, {});
}

function formatArticle(article, counts = {}) {
  const value = article.toObject ? article.toObject() : article;
  return { ...value, feedback: counts[value._id.toString()] || { helpful: 0, notHelpful: 0 } };
}

function publicQuery(req) {
  const filter = { status: "Published" };
  if (req.query.category?.trim()) filter.category = req.query.category.trim();
  if (req.query.search?.trim()) {
    filter.$and = searchConditions(req.query.search);
  }
  return filter;
}

async function listArticles(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 12;
  const filter = publicQuery(req);
  const [articles, total] = await Promise.all([
    KnowledgeArticle.find(filter)
      .select("title slug summary category tags author publishedAt updatedAt")
      .sort({ publishedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("author", "name"),
    KnowledgeArticle.countDocuments(filter),
  ]);
  return sendSuccess(res, { articles }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function listCategories(_req, res) {
  const categories = await KnowledgeArticle.distinct("category", { status: "Published" });
  return sendSuccess(res, { categories: categories.sort((a, b) => a.localeCompare(b)) });
}

async function suggestions(req, res) {
  const filter = { status: "Published" };
  const conditions = [];
  if (req.query.category?.trim()) conditions.push({ category: req.query.category.trim() });
  if (req.query.search?.trim()) {
    conditions.push({ $and: searchConditions(req.query.search) });
  }
  if (!conditions.length) return sendSuccess(res, { articles: [] });
  filter.$or = conditions;
  const articles = await KnowledgeArticle.find(filter)
    .select("title slug summary category tags")
    .sort({ publishedAt: -1, _id: -1 })
    .limit(4);
  return sendSuccess(res, { articles });
}

async function getArticle(req, res) {
  const article = await KnowledgeArticle.findOne({ slug: req.params.slug, status: "Published" })
    .populate("author", "name");
  if (!article) throw httpError("Knowledge article not found", 404);
  const related = await KnowledgeArticle.find({
    _id: { $ne: article._id },
    status: "Published",
    $or: [{ category: article.category }, ...(article.tags.length ? [{ tags: { $in: article.tags } }] : [])],
  })
    .select("title slug summary category")
    .sort({ publishedAt: -1, _id: -1 })
    .limit(4);
  const counts = await feedbackCounts([article._id]);
  return sendSuccess(res, { article: formatArticle(article, counts), related });
}

async function listManagedArticles(req, res) {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const articles = await KnowledgeArticle.find(filter)
    .select("title slug summary category status author updatedAt publishedAt")
    .sort({ updatedAt: -1 })
    .limit(100)
    .populate("author", "name");
  return sendSuccess(res, { articles });
}

async function getManagedArticle(req, res) {
  const article = await KnowledgeArticle.findById(req.params.id).populate("author", "name");
  if (!article) throw httpError("Knowledge article not found", 404);
  return sendSuccess(res, { article });
}

async function createArticle(req, res) {
  const fields = articleFields(req.body);
  let slug = slugBase(fields.title);
  if (await KnowledgeArticle.exists({ slug })) slug = `${slug}-${Date.now().toString(36)}`;
  const article = await KnowledgeArticle.create({
    ...fields,
    slug,
    author: req.user._id,
    updatedBy: req.user._id,
    publishedAt: fields.status === "Published" ? new Date() : null,
  });
  return sendSuccess(res, { article }, 201);
}

async function updateArticle(req, res) {
  const article = await KnowledgeArticle.findById(req.params.id);
  if (!article) throw httpError("Knowledge article not found", 404);

  const fields = articleFields(req.body);
  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined) article[field] = value;
  }
  if (req.body.status === "Published" && article.publishedAt === null) article.publishedAt = new Date();
  if (req.body.status === "Draft") article.publishedAt = null;
  article.updatedBy = req.user._id;
  await article.save();
  return sendSuccess(res, { article });
}

async function submitFeedback(req, res) {
  const article = await KnowledgeArticle.findOne({ _id: req.params.id, status: "Published" }).select("_id");
  if (!article) throw httpError("Knowledge article not found", 404);
  const feedback = await ArticleFeedback.findOneAndUpdate(
    { article: article._id, user: req.user._id },
    { $set: { helpful: req.body.helpful } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
  );
  const [helpful, notHelpful] = await Promise.all([
    ArticleFeedback.countDocuments({ article: article._id, helpful: true }),
    ArticleFeedback.countDocuments({ article: article._id, helpful: false }),
  ]);
  return sendSuccess(res, { feedback, counts: { helpful, notHelpful } });
}

module.exports = {
  listArticles,
  listCategories,
  suggestions,
  getArticle,
  listManagedArticles,
  getManagedArticle,
  createArticle,
  updateArticle,
  submitFeedback,
};
