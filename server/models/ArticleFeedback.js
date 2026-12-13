const mongoose = require("mongoose");

const articleFeedbackSchema = new mongoose.Schema(
  {
    article: { type: mongoose.Schema.Types.ObjectId, ref: "KnowledgeArticle", required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    helpful: { type: Boolean, required: true },
  },
  { timestamps: true },
);

articleFeedbackSchema.index({ article: 1, user: 1 }, { unique: true });

module.exports = mongoose.model("ArticleFeedback", articleFeedbackSchema);
