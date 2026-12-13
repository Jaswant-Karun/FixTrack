const express = require("express");
const { body, param, query } = require("express-validator");
const controller = require("../controllers/knowledgeController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");

const staff = requireRole("AGENT", "ADMIN");
const router = express.Router();

router.get(
  "/articles",
  query("search").optional({ values: "falsy" }).trim().isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  query("category").optional({ values: "falsy" }).trim().isLength({ max: 80 }).withMessage("Category cannot exceed 80 characters"),
  query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 30 }).withMessage("Limit must be between 1 and 30"),
  validate,
  asyncHandler(controller.listArticles),
);
router.get("/categories", asyncHandler(controller.listCategories));
router.get(
  "/suggestions",
  query("category").optional({ values: "falsy" }).trim().isLength({ max: 80 }),
  query("search").optional({ values: "falsy" }).trim().isLength({ max: 120 }),
  validate,
  asyncHandler(controller.suggestions),
);
router.get(
  "/articles/:slug",
  param("slug").isSlug().withMessage("Article slug is invalid"),
  validate,
  asyncHandler(controller.getArticle),
);

router.get(
  "/manage/articles",
  authenticate,
  staff,
  query("status").optional().isIn(["Draft", "Published"]).withMessage("Status must be Draft or Published"),
  validate,
  asyncHandler(controller.listManagedArticles),
);
router.get(
  "/manage/articles/:id",
  authenticate,
  staff,
  param("id").isMongoId().withMessage("Article ID is invalid"),
  validate,
  asyncHandler(controller.getManagedArticle),
);
router.post(
  "/articles",
  authenticate,
  staff,
  body("title").trim().isLength({ min: 4, max: 140 }).withMessage("Title must be 4 to 140 characters"),
  body("summary").trim().isLength({ min: 10, max: 300 }).withMessage("Summary must be 10 to 300 characters"),
  body("content").trim().isLength({ min: 20, max: 20000 }).withMessage("Content must be 20 to 20000 characters"),
  body("category").trim().isLength({ min: 2, max: 80 }).withMessage("Category must be 2 to 80 characters"),
  body("tags").optional().isArray({ max: 10 }).withMessage("Use at most 10 tags"),
  body("tags.*").optional().trim().isLength({ min: 1, max: 40 }).withMessage("Tags must be 1 to 40 characters"),
  body("status").optional().isIn(["Draft", "Published"]).withMessage("Status must be Draft or Published"),
  validate,
  asyncHandler(controller.createArticle),
);
router.patch(
  "/articles/:id",
  authenticate,
  staff,
  param("id").isMongoId().withMessage("Article ID is invalid"),
  body("title").optional().trim().isLength({ min: 4, max: 140 }).withMessage("Title must be 4 to 140 characters"),
  body("summary").optional().trim().isLength({ min: 10, max: 300 }).withMessage("Summary must be 10 to 300 characters"),
  body("content").optional().trim().isLength({ min: 20, max: 20000 }).withMessage("Content must be 20 to 20000 characters"),
  body("category").optional().trim().isLength({ min: 2, max: 80 }).withMessage("Category must be 2 to 80 characters"),
  body("tags").optional().isArray({ max: 10 }).withMessage("Use at most 10 tags"),
  body("tags.*").optional().trim().isLength({ min: 1, max: 40 }).withMessage("Tags must be 1 to 40 characters"),
  body("status").optional().isIn(["Draft", "Published"]).withMessage("Status must be Draft or Published"),
  validate,
  asyncHandler(controller.updateArticle),
);
router.post(
  "/articles/:id/feedback",
  authenticate,
  param("id").isMongoId().withMessage("Article ID is invalid"),
  body("helpful").isBoolean().withMessage("Choose helpful or not helpful"),
  validate,
  asyncHandler(controller.submitFeedback),
);

module.exports = router;
