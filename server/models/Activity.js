const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: {
      type: String,
      enum: ["created", "updated", "priority_changed", "status_changed", "assigned", "resolved", "commented"],
      required: true,
    },
    previousValue: { type: String, default: "" },
    newValue: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activitySchema.index({ ticket: 1, createdAt: -1 });

module.exports = mongoose.model("Activity", activitySchema);
