const express = require("express");
const { body, param, query } = require("express-validator");
const adminController = require("../controllers/adminController");
const feedbackController = require("../controllers/feedbackController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();
router.use(authenticate, requireRole("ADMIN"));

router.get("/dashboard", asyncHandler(adminController.dashboard));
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
