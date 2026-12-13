const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: {
      type: String,
      enum: [
        "created",
        "updated",
        "priority_changed",
        "severity_changed",
        "status_changed",
        "assigned",
        "resolved",
        "reopened",
        "escalated",
        "major_incident_declared",
        "major_incident_cleared",
        "related_linked",
        "related_unlinked",
        "service_requested",
        "approval_requested",
        "approved",
        "rejected",
        "commented",
      ],
      required: true,
    },
    previousValue: { type: String, default: "" },
    newValue: { type: String, default: "" },
  },
  { timestamps: true },
);

activitySchema.index({ ticket: 1, createdAt: -1 });
activitySchema.index({ createdAt: -1 });

module.exports = mongoose.model("Activity", activitySchema);
