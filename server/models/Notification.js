const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: {
      type: String,
      enum: [
        "approval_required",
        "request_approved",
        "request_rejected",
        "sla_warning",
        "sla_breach",
        "sla_escalated",
        "ticket_assigned",
        "ticket_reassigned",
        "ticket_status_changed",
        "new_comment",
        "mention",
        "major_incident_declared",
        "ticket_updated",
        "system",
      ],
      default: "system",
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 400 },
    link: { type: String, trim: true, maxlength: 200, default: "" },
    isRead: { type: Boolean, default: false, index: true },
    eventKey: { type: String, trim: true, maxlength: 200, unique: true, sparse: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, type: 1, createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);
