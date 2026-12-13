const express = require("express");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const automationController = require("../controllers/automationController");
const {
  idRule,
  createRuleRules,
  updateRuleRules,
  toggleRuleRules,
  testRuleRules,
  executionListRules,
} = require("../validators/automations");

const router = express.Router();
router.use(authenticate, requireRole("ADMIN"));

router.get("/", asyncHandler(automationController.listRules));
router.post("/", createRuleRules, validate, asyncHandler(automationController.createRule));
router.get("/:id", idRule, validate, asyncHandler(automationController.getRule));
router.get("/:id/executions", executionListRules, validate, asyncHandler(automationController.listExecutions));
router.post("/:id/test", testRuleRules, validate, asyncHandler(automationController.testRule));
router.patch("/:id/enabled", toggleRuleRules, validate, asyncHandler(automationController.setRuleEnabled));
router.put("/:id", updateRuleRules, validate, asyncHandler(automationController.updateRule));

module.exports = router;
