const express = require("express");
const { body, param, query } = require("express-validator");
const slaController = require("../controllers/slaController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { priorities } = require("../models/Ticket");
const { isValidTimeZone } = require("../models/SLAPolicy");

const router = express.Router();
router.use(authenticate);

router.get("/policies", asyncHandler(slaController.listPolicies));

router.put(
  "/policies/:priority",
  requireRole("ADMIN"),
  param("priority").isIn(priorities).withMessage("Invalid SLA priority"),
  body("name").optional().trim().isLength({ min: 3, max: 80 }).withMessage("Name must be 3 to 80 characters"),
  body("description").optional().trim().isLength({ max: 300 }).withMessage("Description cannot exceed 300 characters"),
  body("firstResponseMinutes").optional().isInt({ min: 1, max: 43200 }).withMessage("First response target must be 1 to 43200 minutes"),
  body("resolutionMinutes").optional().isInt({ min: 1, max: 129600 }).withMessage("Resolution target must be 1 to 129600 minutes"),
  body("warningThresholdPercent").optional().isInt({ min: 50, max: 99 }).withMessage("Warning threshold must be 50 to 99%"),
  body("businessHours.enabled").optional().isBoolean().withMessage("businessHours.enabled must be boolean"),
  body("businessHours.timezone")
    .optional()
    .custom((tz) => isValidTimeZone(tz))
    .withMessage("Provide a valid IANA time zone"),
  body("businessHours.workingDays")
    .optional()
    .isArray({ min: 1 })
    .withMessage("Select at least one working day"),
  body("businessHours.startHour").optional().isInt({ min: 0, max: 23 }).withMessage("Start hour must be 0 to 23"),
  body("businessHours.startMinute").optional().isInt({ min: 0, max: 59 }).withMessage("Start minute must be 0 to 59"),
  body("businessHours.endHour").optional().isInt({ min: 0, max: 23 }).withMessage("End hour must be 0 to 23"),
  body("businessHours.endMinute").optional().isInt({ min: 0, max: 59 }).withMessage("End minute must be 0 to 59"),
  body("escalationRules.escalateOnWarning").optional().isBoolean(),
  body("escalationRules.escalateOnBreach").optional().isBoolean(),
  body("escalationRules.warningEscalationLevel").optional().isInt({ min: 1, max: 3 }),
  body("escalationRules.breachEscalationLevel").optional().isInt({ min: 1, max: 3 }),
  body("escalationRules.autoAssignAdmin").optional({ nullable: true }).isMongoId().withMessage("Auto-assign admin ID is invalid"),
  body("escalationRules.notifyAdmins").optional().isBoolean(),
  body("escalationRules.notifyAssignee").optional().isBoolean(),
  body("isActive").optional().isBoolean(),
  validate,
  asyncHandler(slaController.updatePolicy),
);

router.get(
  "/report",
  requireRole("ADMIN"),
  query("createdFrom").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("createdTo").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
  query("priority").optional({ values: "falsy" }).isIn(priorities).withMessage("Invalid priority filter"),
  validate,
  asyncHandler(slaController.slaReport),
);

router.get(
  "/breaches",
  requireRole("ADMIN"),
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 50 }),
  query("priority").optional({ values: "falsy" }).isIn(priorities),
  query("breachType").optional({ values: "falsy" }).isIn(["First Response", "Resolution"]),
  query("acknowledged").optional({ values: "falsy" }).isIn(["true", "false"]),
  validate,
  asyncHandler(slaController.listBreaches),
);

router.patch(
  "/breaches/:breachId/acknowledge",
  requireRole("ADMIN"),
  param("breachId").isMongoId().withMessage("Breach ID is invalid"),
  validate,
  asyncHandler(slaController.acknowledgeBreach),
);

router.post(
  "/evaluate",
  requireRole("ADMIN"),
  validate,
  asyncHandler(slaController.triggerEvaluation),
);

module.exports = router;
