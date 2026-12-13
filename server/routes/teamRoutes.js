const express = require("express");
const { body, param, query } = require("express-validator");
const teamController = require("../controllers/teamController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const { categories } = require("../models/Ticket");
const { assignmentStrategies } = require("../models/Team");

const router = express.Router();
router.use(authenticate);

const teamIdRule = param("id").isMongoId().withMessage("Team ID is invalid");

router.get("/", requireRole("ADMIN"), asyncHandler(teamController.listTeams));
router.get("/workload", requireRole("ADMIN"), asyncHandler(teamController.getTeamWorkload));
router.get(
  "/suggestions",
  requireRole("ADMIN"),
  query("ticketId").optional({ values: "falsy" }).isMongoId().withMessage("Ticket ID is invalid"),
  query("teamId").optional({ values: "falsy" }).isMongoId().withMessage("Team ID is invalid"),
  query("category").optional({ values: "falsy" }).isIn(categories).withMessage("Category is invalid"),
  query("strategy").optional({ values: "falsy" }).isIn(assignmentStrategies).withMessage("Strategy is invalid"),
  validate,
  asyncHandler(teamController.getSuggestions),
);

router.post(
  "/",
  requireRole("ADMIN"),
  body("name").trim().isLength({ min: 2, max: 80 }).withMessage("Team name must be 2 to 80 characters"),
  body("description").optional().trim().isLength({ max: 300 }).withMessage("Description cannot exceed 300 characters"),
  body("categories").optional().isArray().withMessage("Categories must be an array"),
  body("categories.*").optional().isIn(categories).withMessage("Invalid team category"),
  body("leader").optional({ nullable: true }).isMongoId().withMessage("Leader ID is invalid"),
  body("members").optional().isArray().withMessage("Members must be an array"),
  body("members.*").optional().isMongoId().withMessage("Member ID is invalid"),
  body("assignmentStrategy").optional().isIn(assignmentStrategies).withMessage("Invalid assignment strategy"),
  body("isActive").optional().isBoolean().toBoolean(),
  validate,
  asyncHandler(teamController.createTeam),
);

router.put(
  "/:id",
  requireRole("ADMIN"),
  teamIdRule,
  body("name").optional().trim().isLength({ min: 2, max: 80 }).withMessage("Team name must be 2 to 80 characters"),
  body("description").optional().trim().isLength({ max: 300 }).withMessage("Description cannot exceed 300 characters"),
  body("categories").optional().isArray().withMessage("Categories must be an array"),
  body("categories.*").optional().isIn(categories).withMessage("Invalid team category"),
  body("leader").optional({ nullable: true }).isMongoId().withMessage("Leader ID is invalid"),
  body("members").optional().isArray().withMessage("Members must be an array"),
  body("members.*").optional().isMongoId().withMessage("Member ID is invalid"),
  body("assignmentStrategy").optional().isIn(assignmentStrategies).withMessage("Invalid assignment strategy"),
  body("isActive").optional().isBoolean().toBoolean(),
  validate,
  asyncHandler(teamController.updateTeam),
);

router.post(
  "/:id/members",
  requireRole("ADMIN"),
  teamIdRule,
  body("userId").isMongoId().withMessage("User ID is invalid"),
  validate,
  asyncHandler(teamController.addMember),
);

router.delete(
  "/:id/members/:userId",
  requireRole("ADMIN"),
  teamIdRule,
  param("userId").isMongoId().withMessage("User ID is invalid"),
  validate,
  asyncHandler(teamController.removeMember),
);

router.patch(
  "/:id/leader",
  requireRole("ADMIN"),
  teamIdRule,
  body().custom((_, { req }) => Object.prototype.hasOwnProperty.call(req.body, "leader"))
    .withMessage("Provide a leader ID or null"),
  body("leader").optional({ nullable: true }).isMongoId().withMessage("Leader ID is invalid"),
  validate,
  asyncHandler(teamController.assignLeader),
);

router.delete("/:id", requireRole("ADMIN"), teamIdRule, validate, asyncHandler(teamController.deleteTeam));

module.exports = router;
