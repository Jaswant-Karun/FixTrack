const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    action: {
      type: String,
      enum: [
        "created",
        "updated",
        "priority_changed",
        "severity_changed",
        "status_changed",
        "assigned",
        "team_assigned",
        "resolved",
        "reopened",
        "escalated",
        "major_incident_declared",
        "major_incident_cleared",
        "related_linked",
        "related_unlinked",
        "knowledge_article_linked",
        "knowledge_article_unlinked",
        "service_requested",
        "approval_requested",
        "approved",
        "rejected",
        "sla_warning",
        "sla_breached",
        "sla_paused",
        "sla_resumed",
        "commented",
        "internal_note_added",
        "followed",
        "unfollowed",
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
