const express = require("express");
const rateLimit = require("express-rate-limit");
const { body } = require("express-validator");
const authController = require("../controllers/authController");
const { authenticate } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { registerRules, loginRules, profileRules } = require("../validators/auth");

const router = express.Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT_MAX) || 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, error: { message: "Too many authentication attempts. Try again later." } },
});

router.post("/register", authLimiter, registerRules, validate, asyncHandler(authController.register));
router.post("/login", authLimiter, loginRules, validate, asyncHandler(authController.login));
router.post("/logout", asyncHandler(authController.logout));
router.get("/me", authenticate, asyncHandler(authController.getCurrentUser));
router.patch(
  "/profile",
  authenticate,
  profileRules,
  body().custom((_, { req }) => {
    if (req.body.name === undefined && req.body.email === undefined) {
      throw new Error("Provide a name or email to update");
    }
    return true;
  }),
  validate,
  asyncHandler(authController.updateProfile),
);

module.exports = router;
