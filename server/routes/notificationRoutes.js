const express = require("express");
const { param } = require("express-validator");
const notificationController = require("../controllers/notificationController");
const { authenticate } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();
router.use(authenticate);

router.get("/", asyncHandler(notificationController.listNotifications));
router.patch("/read-all", asyncHandler(notificationController.markAllRead));
router.patch(
  "/:id/read",
  param("id").isMongoId().withMessage("Notification ID is invalid"),
  validate,
  asyncHandler(notificationController.markRead),
);

module.exports = router;
