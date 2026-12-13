const express = require("express");
const mongoose = require("mongoose");
const { body, param } = require("express-validator");
const controller = require("../controllers/savedTicketViewController");
const { authenticate } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();
router.use(authenticate);

router.get("/", asyncHandler(controller.listViews));
router.post(
  "/",
  body("name").isString().trim().isLength({ min: 2, max: 60 }).withMessage("Saved view name must be 2 to 60 characters"),
  body("filters").optional().isObject().withMessage("Saved view filters must be an object"),
  body("isDefault").optional().isBoolean().withMessage("isDefault must be a boolean"),
  validate,
  asyncHandler(controller.createView),
);
router.put(
  "/:id",
  param("id").custom((id) => mongoose.isValidObjectId(id)).withMessage("Saved view ID is invalid"),
  body("name").optional().isString().trim().isLength({ min: 2, max: 60 }).withMessage("Saved view name must be 2 to 60 characters"),
  body("filters").optional().isObject().withMessage("Saved view filters must be an object"),
  body("isDefault").optional().isBoolean().withMessage("isDefault must be a boolean"),
  body().custom((_, { req }) =>
    ["name", "filters", "isDefault"].some((key) => Object.prototype.hasOwnProperty.call(req.body, key)),
  ).withMessage("Provide a saved view name, filters, or default state to update"),
  validate,
  asyncHandler(controller.updateView),
);
router.delete(
  "/:id",
  param("id").custom((id) => mongoose.isValidObjectId(id)).withMessage("Saved view ID is invalid"),
  validate,
  asyncHandler(controller.deleteView),
);

module.exports = router;
