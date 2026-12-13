const { AutomationRule } = require("../models/AutomationRule");
const AutomationExecution = require("../models/AutomationExecution");
const { Ticket } = require("../models/Ticket");
const {
  validateRuleDefinition,
  testRuleConditions,
} = require("../services/automationService");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

function ruleFields(body) {
  return {
    name: body.name.trim(),
    description: body.description?.trim() || "",
    trigger: body.trigger,
    slaThreshold: body.trigger === "sla_threshold_reached" ? body.slaThreshold : null,
    conditions: body.conditions.map(({ field, operator, value }) => ({
      field,
      operator: operator || "equals",
      value: value.trim(),
    })),
    actions: body.actions.map(({ type, value, recipient }) => ({
      type,
      value: value?.trim() || "",
      recipient: recipient || null,
    })),
  };
}

function ruleAuditSnapshot(rule) {
  return {
    name: rule.name,
    description: rule.description,
    trigger: rule.trigger,
    slaThreshold: rule.slaThreshold,
    conditions: rule.conditions.map(({ field, operator, value }) => ({ field, operator, value })),
    actions: rule.actions.map(({ type, value, recipient }) => ({ type, value, recipient })),
    enabled: rule.enabled,
  };
}

async function listRules(_req, res) {
  const rules = await AutomationRule.find()
    .sort({ createdAt: -1, _id: -1 })
    .populate("createdBy", "name")
    .populate("updatedBy", "name");
  return sendSuccess(res, { rules });
}

async function getRule(req, res) {
  const rule = await AutomationRule.findById(req.params.id)
    .populate("createdBy", "name")
    .populate("updatedBy", "name");
  if (!rule) throw httpError("Automation rule not found", 404);
  return sendSuccess(res, { rule });
}

async function createRule(req, res) {
  const fields = ruleFields(req.body);
  await validateRuleDefinition(fields);
  const rule = await AutomationRule.create({
    ...fields,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await recordAudit({
    actor: req.user,
    action: "automation_rule.created",
    resourceType: "automation_rule",
    resourceId: rule._id,
    after: ruleAuditSnapshot(rule),
  });
  return sendSuccess(res, { rule }, 201);
}

async function updateRule(req, res) {
  const fields = ruleFields(req.body);
  await validateRuleDefinition(fields);
  const existing = await AutomationRule.findById(req.params.id);
  if (!existing) throw httpError("Automation rule not found", 404);
  const before = ruleAuditSnapshot(existing);
  const rule = await AutomationRule.findByIdAndUpdate(
    req.params.id,
    { ...fields, updatedBy: req.user._id },
    { returnDocument: "after", runValidators: true },
  );
  if (!rule) throw httpError("Automation rule not found", 404);
  await recordAudit({
    actor: req.user,
    action: "automation_rule.updated",
    resourceType: "automation_rule",
    resourceId: rule._id,
    before,
    after: ruleAuditSnapshot(rule),
  });
  return sendSuccess(res, { rule });
}

async function setRuleEnabled(req, res) {
  const existing = await AutomationRule.findById(req.params.id);
  if (!existing) throw httpError("Automation rule not found", 404);
  const before = ruleAuditSnapshot(existing);
  const rule = await AutomationRule.findByIdAndUpdate(
    req.params.id,
    { enabled: req.body.enabled, updatedBy: req.user._id },
    { returnDocument: "after", runValidators: true },
  );
  if (!rule) throw httpError("Automation rule not found", 404);
  await recordAudit({
    actor: req.user,
    action: req.body.enabled ? "automation_rule.enabled" : "automation_rule.disabled",
    resourceType: "automation_rule",
    resourceId: rule._id,
    before,
    after: ruleAuditSnapshot(rule),
  });
  return sendSuccess(res, { rule });
}

async function testRule(req, res) {
  const [rule, ticket] = await Promise.all([
    AutomationRule.findById(req.params.id),
    Ticket.findById(req.body.ticketId).select("ticketNumber priority category status team"),
  ]);
  if (!rule) throw httpError("Automation rule not found", 404);
  if (!ticket) throw httpError("Ticket not found", 404);
  const result = await testRuleConditions(rule, ticket);
  return sendSuccess(res, { ticket: ticket.ticketNumber, trigger: rule.trigger, ...result });
}

async function listExecutions(req, res) {
  const rule = await AutomationRule.findById(req.params.id).select("_id");
  if (!rule) throw httpError("Automation rule not found", 404);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter = { rule: rule._id };
  if (req.query.status) filter.status = req.query.status;
  const [executions, total] = await Promise.all([
    AutomationExecution.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("ticket", "ticketNumber title"),
    AutomationExecution.countDocuments(filter),
  ]);
  return sendSuccess(
    res,
    { executions },
    200,
    { page, limit, total, pages: Math.ceil(total / limit) },
  );
}

module.exports = {
  listRules,
  getRule,
  createRule,
  updateRule,
  setRuleEnabled,
  testRule,
  listExecutions,
};
