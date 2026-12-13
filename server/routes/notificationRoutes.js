const express = require("express");
const { param, query } = require("express-validator");
const notificationController = require("../controllers/notificationController");
const { authenticate } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const Notification = require("../models/Notification");

const router = express.Router();
router.use(authenticate);

router.get(
  "/",
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 50 }).withMessage("Limit must be between 1 and 50"),
  query("status").optional().isIn(["all", "read", "unread"]).withMessage("Status filter is invalid"),
  query("type").optional().isIn(Notification.schema.path("type").enumValues).withMessage("Notification type is invalid"),
  validate,
  asyncHandler(notificationController.listNotifications),
);
router.patch("/read-all", asyncHandler(notificationController.markAllRead));
router.patch(
  "/:id/unread",
  param("id").isMongoId().withMessage("Notification ID is invalid"),
  validate,
  asyncHandler(notificationController.markUnread),
);
router.patch(
  "/:id/read",
  param("id").isMongoId().withMessage("Notification ID is invalid"),
  validate,
  asyncHandler(notificationController.markRead),
);

module.exports = router;
