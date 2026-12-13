const express = require("express");
const mongoose = require("mongoose");
const { body, param, query } = require("express-validator");
const controller = require("../controllers/assetController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { assetStatuses, assetTypes } = require("../models/Asset");

const router = express.Router();
const staff = requireRole("AGENT", "ADMIN");
router.use(authenticate);

router.get(
  "/",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("search").optional({ values: "falsy" }).trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  query("status").optional({ values: "falsy" }).isIn(assetStatuses).withMessage("Asset status filter is invalid"),
  query("assetType").optional({ values: "falsy" }).isIn(assetTypes).withMessage("Asset type filter is invalid"),
  query("category").optional({ values: "falsy" }).trim().isLength({ max: 80 }).withMessage("Category cannot exceed 80 characters"),
  query("assignedUser").optional({ values: "falsy" }).custom((value) => value === "unassigned" || mongoose.isValidObjectId(value))
    .withMessage("Assigned user filter is invalid"),
  validate,
  asyncHandler(controller.listAssets),
);
router.get("/options", asyncHandler(controller.listAssetOptions));
router.get(
  "/assignees",
  staff,
  asyncHandler(controller.listAssignees),
);
router.get(
  "/warranty-alerts",
  staff,
  query("days").optional().isInt({ min: 1, max: 365 }).withMessage("Warranty alert days must be between 1 and 365"),
  validate,
  asyncHandler(controller.listWarrantyAlerts),
);
router.get(
  "/:id/history",
  staff,
  param("id").isMongoId().withMessage("Asset ID is invalid"),
  query("page").optional().isInt({ min: 1 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),
  validate,
  asyncHandler(controller.listAssetHistory),
);
router.get(
  "/:id",
  param("id").isMongoId().withMessage("Asset ID is invalid"),
  validate,
  asyncHandler(controller.getAsset),
);
router.post(
  "/",
  staff,
  body("assetTag").trim().isLength({ min: 2, max: 40 }).withMessage("Asset tag must be 2 to 40 characters"),
  body("name").trim().isLength({ min: 2, max: 120 }).withMessage("Name must be 2 to 120 characters"),
  body("assetType").isIn(assetTypes).withMessage("Choose a valid asset type"),
  body("category").trim().isLength({ min: 2, max: 80 }).withMessage("Category must be 2 to 80 characters"),
  body("serialNumber").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  body("manufacturer").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  body("model").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  body("purchaseDate").optional({ values: "falsy" }).isISO8601().withMessage("Purchase date must be a valid date"),
  body("warrantyExpiration").optional({ values: "falsy" }).isISO8601().withMessage("Warranty expiration must be a valid date"),
  body("status").optional().isIn(assetStatuses).withMessage("Choose a valid asset status"),
  validate,
  asyncHandler(controller.createAsset),
);
router.patch(
  "/:id",
  staff,
  param("id").isMongoId().withMessage("Asset ID is invalid"),
  body("assetTag").optional().trim().isLength({ min: 2, max: 40 }),
  body("name").optional().trim().isLength({ min: 2, max: 120 }),
  body("assetType").optional().isIn(assetTypes),
  body("category").optional().trim().isLength({ min: 2, max: 80 }),
  body("serialNumber").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  body("manufacturer").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  body("model").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  body("purchaseDate").optional({ values: "falsy" }).isISO8601(),
  body("warrantyExpiration").optional({ values: "falsy" }).isISO8601(),
  body("status").optional().isIn(assetStatuses),
  validate,
  asyncHandler(controller.updateAsset),
);
router.patch(
  "/:id/assignment",
  staff,
  param("id").isMongoId().withMessage("Asset ID is invalid"),
  body().custom((_, { req }) => Object.prototype.hasOwnProperty.call(req.body, "assignedUser"))
    .withMessage("Provide an assignedUser ID or null to unassign"),
  body("assignedUser").optional({ nullable: true }).isMongoId().withMessage("Assigned user ID is invalid"),
  validate,
  asyncHandler(controller.updateAssignment),
);
router.post(
  "/:id/maintenance",
  staff,
  param("id").isMongoId().withMessage("Asset ID is invalid"),
  body("maintenanceType").trim().isLength({ min: 3, max: 120 }).withMessage("Maintenance type must be 3 to 120 characters"),
  body("notes").trim().isLength({ min: 3, max: 2000 }).withMessage("Maintenance notes must be 3 to 2000 characters"),
  body("maintenanceDate").optional({ values: "falsy" }).isISO8601().withMessage("Maintenance date must be valid"),
  validate,
  asyncHandler(controller.addMaintenance),
);

module.exports = router;
