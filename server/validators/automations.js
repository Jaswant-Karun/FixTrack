const { body, param, query } = require("express-validator");
const { triggerTypes, conditionFields, actionTypes } = require("../models/AutomationRule");

const idRule = param("id").isMongoId().withMessage("Automation rule ID is invalid");

const ruleFields = [
  body("name").isString().trim().isLength({ min: 2, max: 80 }).withMessage("Rule name must be 2 to 80 characters"),
  body("description").optional().isString().isLength({ max: 300 }).withMessage("Description cannot exceed 300 characters"),
  body("trigger").isIn(triggerTypes).withMessage("Choose a supported trigger"),
  body("slaThreshold").optional({ nullable: true }).isIn(["warning", "breach"]).withMessage("SLA threshold is invalid"),
  body("conditions").isArray({ max: 4 }).withMessage("Provide no more than four conditions"),
  body("conditions.*.field").isIn(conditionFields).withMessage("Condition field is invalid"),
  body("conditions.*.operator").optional().isIn(["equals"]).withMessage("Condition operator is invalid"),
  body("conditions.*.value").isString().trim().isLength({ min: 1, max: 100 }).withMessage("Condition value is required"),
  body("actions").isArray({ min: 1, max: 10 }).withMessage("Provide between one and ten actions"),
  body("actions.*.type").isIn(actionTypes).withMessage("Action type is invalid"),
  body("actions.*.value").optional({ values: "falsy" }).isString().isLength({ max: 280 }).withMessage("Action value cannot exceed 280 characters"),
  body("actions.*.recipient").optional({ values: "falsy" }).isIn(["ticket_creator", "assigned_agent", "team_members"])
    .withMessage("Notification recipient is invalid"),
];

const createRuleRules = [...ruleFields];
const updateRuleRules = [idRule, ...ruleFields];
const toggleRuleRules = [
  idRule,
  body("enabled").isBoolean().withMessage("Enabled must be true or false"),
];
const testRuleRules = [
  idRule,
  body("ticketId").isMongoId().withMessage("Ticket ID is invalid"),
];
const executionListRules = [
  idRule,
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 50 }).withMessage("Limit must be between 1 and 50"),
  query("status").optional({ values: "falsy" }).isIn(["running", "succeeded", "failed", "skipped"])
    .withMessage("Execution status is invalid"),
];

module.exports = {
  idRule,
  createRuleRules,
  updateRuleRules,
  toggleRuleRules,
  testRuleRules,
  executionListRules,
};
