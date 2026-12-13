const express = require("express");
const { body, param, query } = require("express-validator");
const controller = require("../controllers/changeController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { changeTypes, changeStatuses, implementationResults } = controller;

const router = express.Router();
router.use(authenticate, requireRole("AGENT", "ADMIN"));

const idRule = param("id").isMongoId().withMessage("Change ID is invalid");
const ownerRule = body("owner").optional({ nullable: true }).isMongoId().withMessage("Owner ID is invalid");
const titleRule = body("title").trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters");
const descriptionRule = body("description").trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters");
const justificationRule = body("businessJustification").trim().isLength({ min: 10, max: 3000 }).withMessage("Business justification must be 10 to 3000 characters");
const riskRule = body("riskAssessment").trim().isLength({ min: 10, max: 3000 }).withMessage("Risk assessment must be 10 to 3000 characters");
const impactRule = body("impactAssessment").trim().isLength({ min: 10, max: 3000 }).withMessage("Impact assessment must be 10 to 3000 characters");
const rollbackRule = body("rollbackPlan").trim().isLength({ min: 10, max: 3000 }).withMessage("Rollback plan must be 10 to 3000 characters");
const plannedStartRule = body("plannedStart").isISO8601().toDate().withMessage("Planned start must be a valid date");
const plannedEndRule = body("plannedEnd").isISO8601().toDate().withMessage("Planned end must be a valid date");

router.get(
  "/",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 50 }).withMessage("Limit must be between 1 and 50"),
  query("status").optional().isIn(changeStatuses).withMessage("Change status is invalid"),
  query("type").optional().isIn(changeTypes).withMessage("Change type is invalid"),
  query("approvalStatus").optional().isIn(["Pending", "Approved", "Rejected"]).withMessage("Approval status is invalid"),
  query("search").optional().trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(controller.listChanges),
);
router.get("/summary", asyncHandler(controller.getChangeSummary));
router.get("/owners", asyncHandler(controller.listChangeOwners));
router.get(
  "/incidents",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 20 }).withMessage("Limit must be between 1 and 20"),
  query("changeId").optional().isMongoId().withMessage("Change ID is invalid"),
  query("search").optional().trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(controller.listLinkableIncidents),
);
router.get(
  "/problems",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 20 }).withMessage("Limit must be between 1 and 20"),
  query("changeId").optional().isMongoId().withMessage("Change ID is invalid"),
  query("search").optional().trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(controller.listLinkableProblems),
);
router.post(
  "/",
  body("type").isIn(changeTypes).withMessage("Change type is invalid"),
  titleRule,
  descriptionRule,
  justificationRule,
  riskRule,
  impactRule,
  plannedStartRule,
  plannedEndRule,
  rollbackRule,
  ownerRule,
  validate,
  asyncHandler(controller.createChange),
);
router.get("/:id", idRule, validate, asyncHandler(controller.getChange));
router.patch(
  "/:id",
  idRule,
  body("type").optional().isIn(changeTypes).withMessage("Change type is invalid"),
  body("title").optional().trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").optional().trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("businessJustification").optional().trim().isLength({ min: 10, max: 3000 }).withMessage("Business justification must be 10 to 3000 characters"),
  body("riskAssessment").optional().trim().isLength({ min: 10, max: 3000 }).withMessage("Risk assessment must be 10 to 3000 characters"),
  body("impactAssessment").optional().trim().isLength({ min: 10, max: 3000 }).withMessage("Impact assessment must be 10 to 3000 characters"),
  body("plannedStart").optional().isISO8601().toDate().withMessage("Planned start must be a valid date"),
  body("plannedEnd").optional().isISO8601().toDate().withMessage("Planned end must be a valid date"),
  body("rollbackPlan").optional().trim().isLength({ min: 10, max: 3000 }).withMessage("Rollback plan must be 10 to 3000 characters"),
  validate,
  asyncHandler(controller.updateChange),
);
router.post(
  "/:id/review",
  requireRole("ADMIN"),
  idRule,
  body("notes").trim().isLength({ min: 10, max: 3000 }).withMessage("Review notes must be 10 to 3000 characters"),
  validate,
  asyncHandler(controller.reviewChange),
);
router.post(
  "/:id/approval",
  requireRole("ADMIN"),
  idRule,
  body("decision").isIn(["Approved", "Rejected"]).withMessage("Decision must be Approved or Rejected"),
  body("note").optional().trim().isLength({ max: 1500 }).withMessage("Approval note cannot exceed 1500 characters"),
  validate,
  asyncHandler(controller.decideChange),
);
router.post(
  "/:id/schedule",
  idRule,
  plannedStartRule,
  plannedEndRule,
  validate,
  asyncHandler(controller.scheduleChange),
);
router.patch(
  "/:id/owner",
  requireRole("ADMIN"),
  idRule,
  body("owner").optional({ nullable: true }).isMongoId().withMessage("Owner ID is invalid"),
  validate,
  asyncHandler(controller.assignChangeOwner),
);
router.post(
  "/:id/implementation/start",
  idRule,
  validate,
  asyncHandler(controller.startImplementation),
);
router.post(
  "/:id/implementation/outcome",
  idRule,
  body("result").isIn(implementationResults).withMessage("Implementation result must be Successful or Failed"),
  body("details").trim().isLength({ min: 10, max: 3000 }).withMessage("Implementation details must be 10 to 3000 characters"),
  validate,
  asyncHandler(controller.recordImplementationOutcome),
);
router.post(
  "/:id/post-implementation-review",
  requireRole("ADMIN"),
  idRule,
  body("notes").trim().isLength({ min: 10, max: 3000 }).withMessage("Post-implementation review notes must be 10 to 3000 characters"),
  validate,
  asyncHandler(controller.reviewEmergencyOutcome),
);
router.post(
  "/:id/incidents",
  idRule,
  body("incidentId").isMongoId().withMessage("Incident ID is invalid"),
  validate,
  asyncHandler(controller.linkIncident),
);
router.delete(
  "/:id/incidents/:incidentId",
  idRule,
  param("incidentId").isMongoId().withMessage("Incident ID is invalid"),
  validate,
  asyncHandler(controller.unlinkIncident),
);
router.post(
  "/:id/problems",
  idRule,
  body("problemId").isMongoId().withMessage("Problem ID is invalid"),
  validate,
  asyncHandler(controller.linkProblem),
);
router.delete(
  "/:id/problems/:problemId",
  idRule,
  param("problemId").isMongoId().withMessage("Problem ID is invalid"),
  validate,
  asyncHandler(controller.unlinkProblem),
);

module.exports = router;
