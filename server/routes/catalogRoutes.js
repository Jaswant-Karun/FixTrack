const express = require("express");
const { body, param, query } = require("express-validator");
const catalogController = require("../controllers/catalogController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { serviceCategories } = require("../models/CatalogItem");
const { categories, priorities } = require("../models/Ticket");

const router = express.Router();
router.use(authenticate);

router.get(
  "/",
  query("category").optional({ values: "falsy" }).isIn(serviceCategories).withMessage("Category filter is invalid"),
  query("approvalRequired").optional({ values: "falsy" }).isIn(["true", "false"]).withMessage("Approval filter is invalid"),
  query("search").optional({ values: "falsy" }).isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  validate,
  asyncHandler(catalogController.listCatalog),
);

router.get("/:id", asyncHandler(catalogController.getCatalogItem));

router.post(
  "/",
  requireRole("ADMIN"),
  body("title").trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").trim().isLength({ min: 10, max: 1000 }).withMessage("Description must be 10 to 1000 characters"),
  body("category").isIn(serviceCategories).withMessage("Choose a valid service category"),
  body("ticketCategory").optional().isIn(categories).withMessage("Choose a valid ticket category"),
  body("defaultPriority").optional().isIn(priorities).withMessage("Choose a valid priority"),
  body("approvalRequired").optional().isBoolean().withMessage("approvalRequired must be boolean"),
  validate,
  asyncHandler(catalogController.createCatalogItem),
);

router.patch(
  "/:id",
  requireRole("ADMIN"),
  param("id").isMongoId().withMessage("Catalog item ID is invalid"),
  body("title").optional().trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").optional().trim().isLength({ min: 10, max: 1000 }).withMessage("Description must be 10 to 1000 characters"),
  body("category").optional().isIn(serviceCategories).withMessage("Choose a valid service category"),
  body("isActive").optional().isBoolean().withMessage("isActive must be boolean"),
  validate,
  asyncHandler(catalogController.updateCatalogItem),
);

router.post(
  "/:id/requests",
  body("title").optional({ values: "falsy" }).trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").optional({ values: "falsy" }).trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  validate,
  asyncHandler(catalogController.submitServiceRequest),
);

module.exports = router;
