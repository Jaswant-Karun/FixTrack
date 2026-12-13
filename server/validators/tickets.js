const { body, param, query } = require("express-validator");
const mongoose = require("mongoose");
const {
  categories,
  priorities,
  statuses,
  ticketTypes,
  severities,
  impactLevels,
  urgencyLevels,
} = require("../models/Ticket");

const idRule = param("id").isMongoId().withMessage("Ticket ID is invalid");
const customFieldsRule = body("customFields")
  .optional({ values: "falsy" })
  .custom((value) => value && typeof value === "object" && !Array.isArray(value))
  .withMessage("Custom field values must be an object");

const createTicketRules = [
  body("title").trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("category").isIn(categories).withMessage("Choose a valid category"),
  body("type").optional().isIn(["Incident"]).withMessage("Service requests must be submitted through the service catalog"),
  body("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
  body("impact").optional().isIn(impactLevels).withMessage("Choose a valid impact level"),
  body("urgency").optional().isIn(urgencyLevels).withMessage("Choose a valid urgency level"),
  body("severity").optional().isIn(severities).withMessage("Choose a valid severity"),
  body("assetId").optional({ values: "falsy" }).isMongoId().withMessage("Asset ID is invalid"),
  customFieldsRule,
];

const updateTicketRules = [
  idRule,
  body("title").optional().trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").optional().trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("category").optional().isIn(categories).withMessage("Choose a valid category"),
  body("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
  body("impact").optional().isIn(impactLevels).withMessage("Choose a valid impact level"),
  body("urgency").optional().isIn(urgencyLevels).withMessage("Choose a valid urgency level"),
  body("severity").optional().isIn(severities).withMessage("Choose a valid severity"),
  body("resolutionDetails").optional().trim().isLength({ max: 3000 }).withMessage("Resolution details cannot exceed 3000 characters"),
  body("assetId").optional({ values: "falsy" }).isMongoId().withMessage("Asset ID is invalid"),
  customFieldsRule,
];

const statusRules = [
  idRule,
  body("status").isIn(statuses).withMessage("Choose a valid status"),
  body("resolutionDetails").optional().trim().isLength({ max: 3000 }).withMessage("Resolution details cannot exceed 3000 characters"),
];

const classificationRules = [
  idRule,
  body("severity").optional().isIn(severities).withMessage("Choose a valid severity"),
  body("impact").optional().isIn(impactLevels).withMessage("Choose a valid impact level"),
  body("urgency").optional().isIn(urgencyLevels).withMessage("Choose a valid urgency level"),
  body("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
];

const majorIncidentRules = [
  idRule,
  body("isMajorIncident").isBoolean().withMessage("isMajorIncident must be true or false"),
  body("reason").optional().trim().isLength({ max: 500 }).withMessage("Reason cannot exceed 500 characters"),
];

const escalateRules = [
  idRule,
  body("escalationLevel").isInt({ min: 1, max: 3 }).withMessage("Escalation level must be between 1 and 3"),
  body("reason").trim().isLength({ min: 4, max: 500 }).withMessage("Escalation reason must be 4 to 500 characters"),
];

const reopenRules = [
  idRule,
  body("reason").trim().isLength({ min: 4, max: 500 }).withMessage("Reopen reason must be 4 to 500 characters"),
];

const slaPauseRules = [
  idRule,
  body("reason").trim().isLength({ min: 3, max: 200 }).withMessage("Pause reason must be 3 to 200 characters"),
];

const relatedIncidentRules = [
  idRule,
  body("relatedTicketId").isMongoId().withMessage("Related incident ID is invalid"),
];

const unlinkRelatedRules = [
  idRule,
  param("relatedId").isMongoId().withMessage("Related incident ID is invalid"),
];

const assignRules = [
  idRule,
  body()
    .custom(
      (_, { req }) =>
        Object.prototype.hasOwnProperty.call(req.body, "assignedTo") ||
        Object.prototype.hasOwnProperty.call(req.body, "team"),
    )
    .withMessage("Provide an assignee ID, team ID, or null to unassign"),
  body("assignedTo").optional({ nullable: true }).isMongoId().withMessage("Assignee is invalid"),
  body("team").optional({ nullable: true }).isMongoId().withMessage("Team ID is invalid"),
];

const commentRules = [
  idRule,
  body("content").trim().isLength({ min: 1, max: 3000 }).withMessage("Comment must be between 1 and 3000 characters"),
  body("visibility").optional().isIn(["public", "internal"]).withMessage("Visibility must be public or internal"),
  body("mentions").optional().isArray({ max: 20 }).withMessage("Mentions must contain no more than 20 user IDs"),
  body("mentions.*").optional().isMongoId().withMessage("Mentioned user ID is invalid"),
];

const listRules = [
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("type").optional({ values: "falsy" }).isIn(ticketTypes).withMessage("Type filter is invalid"),
  query("status").optional({ values: "falsy" }).isIn(statuses).withMessage("Status filter is invalid"),
  query("category").optional({ values: "falsy" }).isIn(categories).withMessage("Category filter is invalid"),
  query("priority").optional({ values: "falsy" }).isIn(priorities).withMessage("Priority filter is invalid"),
  query("severity").optional({ values: "falsy" }).isIn(severities).withMessage("Severity filter is invalid"),
  query("isMajorIncident").optional({ values: "falsy" }).isIn(["true", "false"]).withMessage("Major incident filter is invalid"),
  query("escalationLevel").optional({ values: "falsy" }).isInt({ min: 0, max: 3 }).withMessage("Escalation filter is invalid"),
  query("search").optional({ values: "falsy" }).isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  query("sortBy").optional({ values: "falsy" }).isIn(["createdAt", "updatedAt", "ticketNumber", "title", "priority", "severity", "status"]).withMessage("Sort field is invalid"),
  query("order").optional({ values: "falsy" }).isIn(["asc", "desc"]).withMessage("Sort order must be asc or desc"),
  query("assignedTo").optional({ values: "falsy" }).custom((value) => value === "unassigned" || mongoose.isValidObjectId(value))
    .withMessage("Assignee filter is invalid"),
  query("team").optional({ values: "falsy" }).custom((value) => value === "unassigned" || mongoose.isValidObjectId(value))
    .withMessage("Team filter is invalid"),
  query("createdFrom").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("createdTo").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
];

module.exports = {
  idRule,
  createTicketRules,
  updateTicketRules,
  statusRules,
  classificationRules,
  majorIncidentRules,
  escalateRules,
  reopenRules,
  slaPauseRules,
  relatedIncidentRules,
  unlinkRelatedRules,
  assignRules,
  commentRules,
  listRules,
};
