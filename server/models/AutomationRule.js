const mongoose = require("mongoose");
const { categories, priorities, statuses } = require("./Ticket");

const triggerTypes = [
  "ticket_created",
  "priority_changed",
  "status_changed",
  "category_matched",
  "sla_threshold_reached",
];
const conditionFields = ["priority", "category", "status", "team"];
const actionTypes = ["assign_team", "set_priority", "add_tag", "send_notification", "escalate_ticket"];

const conditionSchema = new mongoose.Schema(
  {
    field: { type: String, enum: conditionFields, required: true },
    operator: { type: String, enum: ["equals"], default: "equals" },
    value: { type: String, required: true, trim: true, maxlength: 100 },
  },
  { _id: false },
);

const actionSchema = new mongoose.Schema(
  {
    type: { type: String, enum: actionTypes, required: true },
    value: { type: String, trim: true, maxlength: 300, default: "" },
    recipient: {
      type: String,
      enum: ["ticket_creator", "assigned_agent", "team_members"],
      default: null,
    },
  },
  { _id: false },
);

const automationRuleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    trigger: { type: String, enum: triggerTypes, required: true, index: true },
    slaThreshold: { type: String, enum: ["warning", "breach"], default: null },
    conditions: { type: [conditionSchema], default: [] },
    actions: { type: [actionSchema], required: true, validate: [(actions) => actions.length > 0, "At least one action is required"] },
    enabled: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

automationRuleSchema.index({ enabled: 1, trigger: 1 });

module.exports = {
  AutomationRule: mongoose.model("AutomationRule", automationRuleSchema),
  triggerTypes,
  conditionFields,
  actionTypes,
  categories,
  priorities,
  statuses,
};
