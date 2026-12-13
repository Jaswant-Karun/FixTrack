const express = require("express");
const { body, param, query } = require("express-validator");
const adminController = require("../controllers/adminController");
const feedbackController = require("../controllers/feedbackController");
const reportController = require("../controllers/reportController");
const auditLogController = require("../controllers/auditLogController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { categories, priorities, statuses, ticketTypes } = require("../models/Ticket");
const { assetTypes, assetStatuses } = require("../models/Asset");

const router = express.Router();
router.use(authenticate, requireRole("ADMIN"));

router.get("/dashboard", asyncHandler(adminController.dashboard));
router.get(
  "/audit-logs",
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("action").optional({ values: "falsy" }).trim().isLength({ max: 100 }).withMessage("Action cannot exceed 100 characters"),
  query("resourceType").optional({ values: "falsy" }).isIn([
    "authentication",
    "ticket",
    "user",
    "sla_policy",
    "automation_rule",
    "change_request",
    "asset",
    "duplicate_suggestion",
    "ticket_field_config",
  ]).withMessage("Resource type is invalid"),
  query("actor").optional({ values: "falsy" }).isMongoId().withMessage("Actor ID is invalid"),
  query("from").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("to").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
  validate,
  asyncHandler(auditLogController.listAuditLogs),
);
const reportQueryRules = () => [
  query("from").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("to").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
  query("category").optional({ values: "falsy" }).isIn(categories).withMessage("Category filter is invalid"),
  query("priority").optional({ values: "falsy" }).isIn(priorities).withMessage("Priority filter is invalid"),
  query("status").optional({ values: "falsy" }).isIn(statuses).withMessage("Status filter is invalid"),
  query("type").optional({ values: "falsy" }).isIn(ticketTypes).withMessage("Ticket type filter is invalid"),
  query("teamId").optional({ values: "falsy" }).isMongoId().withMessage("Team ID is invalid"),
  query("agentId").optional({ values: "falsy" }).isMongoId().withMessage("Agent ID is invalid"),
  query("assetType").optional({ values: "falsy" }).isIn(assetTypes).withMessage("Asset type filter is invalid"),
  query("assetStatus").optional({ values: "falsy" }).isIn(assetStatuses).withMessage("Asset status filter is invalid"),
  validate,
];

router.get("/reports", reportQueryRules(), asyncHandler(reportController.getReports));
router.get(
  "/reports/export",
  query("report").isIn(reportController.reportTypes).withMessage("Report type is invalid"),
  reportQueryRules(),
  asyncHandler(reportController.exportReport),
);
router.get(
  "/feedback",
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("from").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("to").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
  query("agent").optional({ values: "falsy" }).isMongoId().withMessage("Agent ID is invalid"),
  validate,
  asyncHandler(feedbackController.adminFeedbackOverview),
);
router.get(
  "/analytics",
  query("createdFrom").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("createdTo").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
  validate,
  asyncHandler(adminController.analytics),
);
router.get(
  "/users",
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("role").optional({ values: "falsy" }).isIn(["USER", "AGENT", "ADMIN"]).withMessage("Role filter is invalid"),
  query("search").optional({ values: "falsy" }).isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(adminController.listUsers),
);
router.patch(
  "/users/:id/role",
  param("id").isMongoId().withMessage("User ID is invalid"),
  body("role").isIn(["USER", "AGENT", "ADMIN"]).withMessage("Role must be USER, AGENT, or ADMIN"),
  validate,
  asyncHandler(adminController.updateUserRole),
);

module.exports = router;
