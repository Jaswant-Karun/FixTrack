const mongoose = require("mongoose");
const { triggerTypes } = require("./AutomationRule");

const conditionResultSchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    expected: { type: String, required: true },
    actual: { type: String, default: "" },
    matched: { type: Boolean, required: true },
  },
  { _id: false },
);

const actionResultSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    status: { type: String, enum: ["succeeded", "skipped"], required: true },
    message: { type: String, required: true, maxlength: 300 },
  },
  { _id: false },
);

const automationExecutionSchema = new mongoose.Schema(
  {
    rule: { type: mongoose.Schema.Types.ObjectId, ref: "AutomationRule", required: true, index: true },
    ruleName: { type: String, required: true, maxlength: 80 },
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
    ticketNumber: { type: String, required: true, maxlength: 40 },
    trigger: { type: String, enum: triggerTypes, required: true },
    eventKey: { type: String, required: true, maxlength: 220 },
    status: { type: String, enum: ["running", "succeeded", "failed", "skipped"], required: true, index: true },
    conditionResults: { type: [conditionResultSchema], default: [] },
    actionResults: { type: [actionResultSchema], default: [] },
    error: { type: String, trim: true, maxlength: 1000, default: "" },
    startedAt: { type: Date, required: true, default: Date.now },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

automationExecutionSchema.index({ rule: 1, eventKey: 1 }, { unique: true });
automationExecutionSchema.index({ rule: 1, createdAt: -1 });
automationExecutionSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("AutomationExecution", automationExecutionSchema);
