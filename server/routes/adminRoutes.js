const express = require("express");
const { body, param } = require("express-validator");
const adminController = require("../controllers/adminController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();
router.use(authenticate, requireRole("ADMIN"));

router.get("/dashboard", asyncHandler(adminController.dashboard));
router.get("/analytics", asyncHandler(adminController.analytics));
router.get("/users", asyncHandler(adminController.listUsers));
router.patch(
  "/users/:id/role",
  param("id").isMongoId().withMessage("User ID is invalid"),
  body("role").isIn(["USER", "ADMIN"]).withMessage("Role must be USER or ADMIN"),
  validate,
  asyncHandler(adminController.updateUserRole),
);

module.exports = router;
