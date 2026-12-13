const { body, param, query } = require("express-validator");
const mongoose = require("mongoose");
const { categories, priorities, statuses } = require("../models/Ticket");

const idRule = param("id").isMongoId().withMessage("Ticket ID is invalid");

const createTicketRules = [
  body("title").trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("category").isIn(categories).withMessage("Choose a valid category"),
  body("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
];

const updateTicketRules = [
  idRule,
  body("title").optional().trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").optional().trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("category").optional().isIn(categories).withMessage("Choose a valid category"),
  body("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
  body("resolutionDetails").optional().trim().isLength({ max: 3000 }).withMessage("Resolution details cannot exceed 3000 characters"),
];

const statusRules = [
  idRule,
  body("status").isIn(statuses).withMessage("Choose a valid status"),
  body("resolutionDetails").optional().trim().isLength({ max: 3000 }).withMessage("Resolution details cannot exceed 3000 characters"),
];

const assignRules = [
  idRule,
  body().custom((_, { req }) => Object.prototype.hasOwnProperty.call(req.body, "assignedTo"))
    .withMessage("Provide an assignee ID or null to unassign"),
  body("assignedTo").optional({ nullable: true }).isMongoId().withMessage("Assignee is invalid"),
];

const commentRules = [
  idRule,
  body("content").trim().isLength({ min: 1, max: 3000 }).withMessage("Comment must be between 1 and 3000 characters"),
];

const listRules = [
  query("page").optional({ values: "falsy" }).isInt({ min: 1 }).withMessage("Page must be a positive integer"),
  query("limit").optional({ values: "falsy" }).isInt({ min: 1, max: 100 }).withMessage("Limit must be between 1 and 100"),
  query("status").optional({ values: "falsy" }).isIn(statuses).withMessage("Status filter is invalid"),
  query("category").optional({ values: "falsy" }).isIn(categories).withMessage("Category filter is invalid"),
  query("priority").optional({ values: "falsy" }).isIn(priorities).withMessage("Priority filter is invalid"),
  query("search").optional({ values: "falsy" }).isLength({ max: 120 }).withMessage("Search cannot exceed 120 characters"),
  query("sortBy").optional({ values: "falsy" }).isIn(["createdAt", "updatedAt", "ticketNumber", "title", "priority", "status"]).withMessage("Sort field is invalid"),
  query("order").optional({ values: "falsy" }).isIn(["asc", "desc"]).withMessage("Sort order must be asc or desc"),
  query("assignedTo").optional({ values: "falsy" }).custom((value) => value === "unassigned" || mongoose.isValidObjectId(value))
    .withMessage("Assignee filter is invalid"),
  query("createdFrom").optional({ values: "falsy" }).isISO8601().withMessage("Start date must be a valid ISO date"),
  query("createdTo").optional({ values: "falsy" }).isISO8601().withMessage("End date must be a valid ISO date"),
];

module.exports = { idRule, createTicketRules, updateTicketRules, statusRules, assignRules, commentRules, listRules };
