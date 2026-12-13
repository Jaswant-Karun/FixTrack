const express = require("express");
const { body, param, query } = require("express-validator");
const catalogController = require("../controllers/catalogController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { serviceCategories } = require("../models/CatalogItem");
const { approvalStatuses, statuses } = require("../models/Ticket");

const router = express.Router();
router.use(authenticate);

router.get(
  "/",
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be positive"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 100 }).withMessage("Limit must be 1–100"),
  query("approvalStatus").optional({ values: "falsy" }).isIn(approvalStatuses).withMessage("Approval status filter is invalid"),
  query("serviceCategory").optional({ values: "falsy" }).isIn(serviceCategories).withMessage("Service category filter is invalid"),
  query("status").optional({ values: "falsy" }).isIn(statuses).withMessage("Status filter is invalid"),
  query("search").optional({ values: "falsy" }).isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(catalogController.listServiceRequests),
);

router.patch(
  "/:id/approval",
  requireRole("ADMIN"),
  param("id").isMongoId().withMessage("Service request ID is invalid"),
  body("decision").isIn(["Approved", "Rejected"]).withMessage("Decision must be Approved or Rejected"),
  body("note").optional().trim().isLength({ max: 500 }).withMessage("Note cannot exceed 500 characters"),
  validate,
  asyncHandler(catalogController.decideServiceApproval),
);

module.exports = router;
