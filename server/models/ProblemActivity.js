const mongoose = require("mongoose");

const problemActivitySchema = new mongoose.Schema(
  {
    problem: { type: mongoose.Schema.Types.ObjectId, ref: "Problem", required: true, index: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    action: {
      type: String,
      enum: [
        "problem_created",
        "problem_updated",
        "owner_assigned",
        "status_changed",
        "incident_linked",
        "incident_unlinked",
        "investigation_note_added",
        "root_cause_recorded",
        "workaround_updated",
        "permanent_resolution_recorded",
        "problem_closed",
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

problemActivitySchema.index({ problem: 1, createdAt: -1 });

module.exports = mongoose.model("ProblemActivity", problemActivitySchema);
