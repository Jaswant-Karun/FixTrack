const mongoose = require("mongoose");
const { priorities, severities } = require("./Ticket");

const breachTypes = ["First Response", "Resolution"];

const slaBreachSchema = new mongoose.Schema(
  {
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
    ticketNumber: { type: String, required: true, trim: true },
    ticketTitle: { type: String, required: true, trim: true },
    priority: { type: String, enum: priorities, required: true, index: true },
    severity: { type: String, enum: severities, default: "SEV-3" },
    policy: { type: mongoose.Schema.Types.ObjectId, ref: "SLAPolicy", default: null },
    policyName: { type: String, trim: true, default: "" },
    breachType: { type: String, enum: breachTypes, required: true, index: true },
    cycle: { type: Number, min: 0, default: 0 },
    targetMinutes: { type: Number, required: true, min: 1 },
    dueAt: { type: Date, required: true },
    breachedAt: { type: Date, required: true, index: true },
    actualCompletedAt: { type: Date, default: null },
    overdueMinutes: { type: Number, min: 0, default: 0 },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    escalationTriggered: { type: Boolean, default: false },
    escalationLevel: { type: Number, min: 0, max: 3, default: 0 },
    acknowledged: { type: Boolean, default: false, index: true },
    acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    acknowledgedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

slaBreachSchema.index({ ticket: 1, breachType: 1, cycle: 1 }, { unique: true });
slaBreachSchema.index({ breachedAt: -1 });

module.exports = {
  SLABreach: mongoose.model("SLABreach", slaBreachSchema),
  breachTypes,
};
