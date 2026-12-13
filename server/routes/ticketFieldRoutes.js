const express = require("express");
const { body, param, query } = require("express-validator");
const controller = require("../controllers/ticketFieldController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { categories } = require("../models/Ticket");
const { fieldTypes } = require("../services/ticketFieldService");

const router = express.Router();
router.use(authenticate);

router.get(
  "/",
  query("category").isIn(categories).withMessage("Ticket category is required and must be valid"),
  validate,
  asyncHandler(controller.getFields),
);
router.put(
  "/:category",
  requireRole("ADMIN"),
  param("category").isIn(categories).withMessage("Ticket category is invalid"),
  body("fields").isArray({ max: 30 }).withMessage("Provide no more than 30 custom field definitions"),
  body("fields.*.key").isString().trim().matches(/^[a-z][a-zA-Z0-9_]{0,39}$/).withMessage("Field keys must start with a lowercase letter and use only letters, numbers, or underscores"),
  body("fields.*.label").isString().trim().isLength({ min: 2, max: 80 }).withMessage("Field labels must be 2 to 80 characters"),
  body("fields.*.type").isIn(fieldTypes).withMessage("Field type is invalid"),
  body("fields.*.required").isBoolean().withMessage("Field required must be boolean"),
  body("fields.*.options").optional().isArray({ max: 50 }).withMessage("Dropdowns may have at most 50 options"),
  body("fields.*.options.*").optional().isString().trim().isLength({ min: 1, max: 100 }).withMessage("Dropdown options must be 1 to 100 characters"),
  validate,
  asyncHandler(controller.updateFields),
);

module.exports = router;
