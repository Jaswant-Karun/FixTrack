const mongoose = require("mongoose");

const knowledgeArticleSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 4, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 180 },
    summary: { type: String, required: true, trim: true, minlength: 10, maxlength: 300 },
    content: { type: String, required: true, trim: true, minlength: 20, maxlength: 20000 },
    category: { type: String, required: true, trim: true, minlength: 2, maxlength: 80, index: true },
    tags: { type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }], default: [] },
    status: { type: String, enum: ["Draft", "Published"], default: "Draft", index: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

knowledgeArticleSchema.index({ status: 1, category: 1, updatedAt: -1 });
knowledgeArticleSchema.index({ title: "text", summary: "text", content: "text", tags: "text" });

module.exports = mongoose.model("KnowledgeArticle", knowledgeArticleSchema);
