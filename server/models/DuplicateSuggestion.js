const mongoose = require("mongoose");

const duplicateSuggestionSchema = new mongoose.Schema(
  {
    leftTicket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true },
    rightTicket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true },
    score: { type: Number, required: true, min: 0, max: 1 },
    reasons: [{ type: String, trim: true, maxlength: 100 }],
    status: {
      type: String,
      enum: ["suggested", "confirmed", "dismissed"],
      default: "suggested",
      index: true,
    },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

duplicateSuggestionSchema.index({ leftTicket: 1, rightTicket: 1 }, { unique: true });
duplicateSuggestionSchema.index({ leftTicket: 1, status: 1, score: -1 });
duplicateSuggestionSchema.index({ rightTicket: 1, status: 1, score: -1 });

module.exports = mongoose.model("DuplicateSuggestion", duplicateSuggestionSchema);
