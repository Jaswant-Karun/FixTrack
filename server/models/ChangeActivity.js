const mongoose = require("mongoose");

const changeActivitySchema = new mongoose.Schema(
  {
    change: { type: mongoose.Schema.Types.ObjectId, ref: "ChangeRequest", required: true, index: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    relatedIncident: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", default: null },
    action: {
      type: String,
      enum: [
        "change_submitted",
        "change_updated",
        "owner_assigned",
        "review_started",
        "change_approved",
        "change_rejected",
        "change_scheduled",
        "implementation_started",
        "implementation_succeeded",
        "implementation_failed",
        "post_implementation_reviewed",
        "incident_linked",
        "incident_unlinked",
        "problem_linked",
        "problem_unlinked",
      ],
      required: true,
    },
    summary: { type: String, required: true, trim: true, maxlength: 240 },
    details: { type: String, trim: true, maxlength: 5000, default: "" },
    previousValue: { type: String, trim: true, maxlength: 3000, default: "" },
    newValue: { type: String, trim: true, maxlength: 3000, default: "" },
  },
  { timestamps: true },
);

changeActivitySchema.index({ change: 1, createdAt: -1 });

module.exports = mongoose.model("ChangeActivity", changeActivitySchema);
