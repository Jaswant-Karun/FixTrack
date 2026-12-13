const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema(
  {
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    content: { type: String, required: true, trim: true, minlength: 1, maxlength: 3000 },
    visibility: { type: String, enum: ["public", "internal"], default: "public", index: true },
    mentions: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true },
);

commentSchema.index({ ticket: 1, createdAt: 1 });

module.exports = mongoose.model("Comment", commentSchema);
