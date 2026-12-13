const express = require("express");
const { body, param, query } = require("express-validator");
const controller = require("../controllers/problemController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { categories, priorities, problemStatuses } = controller;

const router = express.Router();
router.use(authenticate, requireRole("AGENT", "ADMIN"));

const idRule = param("id").isMongoId().withMessage("Problem ID is invalid");
const titleRule = body("title").trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters");
const descriptionRule = body("description").trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters");
const categoryRule = body("category").isIn(categories).withMessage("Category is invalid");
const ownerRule = body("owner").optional({ nullable: true }).isMongoId().withMessage("Owner ID is invalid");

router.get(
  "/",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 50 }).withMessage("Limit must be between 1 and 50"),
  query("status").optional().isIn(problemStatuses).withMessage("Problem status is invalid"),
  query("category").optional().isIn(categories).withMessage("Category is invalid"),
  query("search").optional().trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(controller.listProblems),
);
router.get("/summary", asyncHandler(controller.getProblemSummary));
router.get("/owners", asyncHandler(controller.listProblemOwners));
router.get(
  "/suggestions",
  query("category").optional().isIn(categories).withMessage("Category is invalid"),
  query("problemId").optional().isMongoId().withMessage("Problem ID is invalid"),
  query("title").optional().trim().isLength({ max: 120 }).withMessage("Title cannot exceed 120 characters"),
  query("description").optional().trim().isLength({ max: 5000 }).withMessage("Description cannot exceed 5000 characters"),
  validate,
  asyncHandler(controller.suggestRelatedIncidents),
);
router.get(
  "/incidents",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 20 }).withMessage("Limit must be between 1 and 20"),
  query("category").optional().isIn(categories).withMessage("Category is invalid"),
  query("search").optional().trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  query("problemId").optional().isMongoId().withMessage("Problem ID is invalid"),
  validate,
  asyncHandler(controller.listLinkableIncidents),
);
router.post(
  "/",
  titleRule,
  descriptionRule,
  categoryRule,
  body("priority").optional().isIn(priorities).withMessage("Priority is invalid"),
  ownerRule,
  validate,
  asyncHandler(controller.createProblem),
);
router.get("/:id", idRule, validate, asyncHandler(controller.getProblem));
router.patch(
  "/:id",
  idRule,
  body("title").optional().trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").optional().trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("category").optional().isIn(categories).withMessage("Category is invalid"),
  body("priority").optional().isIn(priorities).withMessage("Priority is invalid"),
  body("status").optional().isIn(problemStatuses).withMessage("Problem status is invalid"),
  body("rootCause").optional().trim().isLength({ max: 3000 }).withMessage("Root cause cannot exceed 3000 characters"),
  body("workaround").optional().trim().isLength({ max: 3000 }).withMessage("Workaround cannot exceed 3000 characters"),
  body("permanentResolution").optional().trim().isLength({ max: 3000 }).withMessage("Permanent resolution cannot exceed 3000 characters"),
  body("closureDetails").optional().trim().isLength({ max: 2000 }).withMessage("Closure details cannot exceed 2000 characters"),
  ownerRule,
  validate,
  asyncHandler(controller.updateProblem),
);
router.post(
  "/:id/notes",
  idRule,
  body("note").trim().isLength({ min: 1, max: 5000 }).withMessage("Investigation note is required and must be at most 5000 characters"),
  validate,
  asyncHandler(controller.addInvestigationNote),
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

module.exports = router;
