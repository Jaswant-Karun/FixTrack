const { body } = require("express-validator");

const registerRules = [
  body("name").trim().isLength({ min: 2, max: 80 }).withMessage("Name must be between 2 and 80 characters"),
  body("email").trim().isEmail().withMessage("Enter a valid email address").normalizeEmail(),
  body("password").isString().isLength({ min: 8, max: 128 }).withMessage("Password must be at least 8 characters"),
];

const loginRules = [
  body("email").trim().isEmail().withMessage("Enter a valid email address").normalizeEmail(),
  body("password").isString().notEmpty().withMessage("Password is required"),
];

const profileRules = [
  body("name").optional().trim().isLength({ min: 2, max: 80 }).withMessage("Name must be between 2 and 80 characters"),
  body("email").optional().trim().isEmail().withMessage("Enter a valid email address").normalizeEmail(),
];

module.exports = { registerRules, loginRules, profileRules };
