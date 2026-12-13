const express = require("express");
const { body, param } = require("express-validator");
const ticketController = require("../controllers/ticketController");
const catalogController = require("../controllers/catalogController");
const feedbackController = require("../controllers/feedbackController");
const duplicateController = require("../controllers/duplicateController");
const { authenticate, requireRole } = require("../middleware/auth");
const { categories } = require("../models/Ticket");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const {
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
} = require("../validators/tickets");

const router = express.Router();
router.use(authenticate);

router
  .route("/")
  .post(createTicketRules, validate, asyncHandler(ticketController.createTicket))
  .get(listRules, validate, asyncHandler(ticketController.listTickets));

router.post(
  "/duplicates/check",
  body("title").trim().isLength({ min: 4, max: 120 }).withMessage("Title must be 4 to 120 characters"),
  body("description").trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be 10 to 5000 characters"),
  body("category").isIn(categories).withMessage("Choose a valid category"),
  body("assetId").optional({ values: "falsy" }).isMongoId().withMessage("Asset ID is invalid"),
  validate,
  asyncHandler(duplicateController.checkDuplicates),
);
router.get(
  "/:id/duplicates",
  idRule,
  validate,
  asyncHandler(duplicateController.getTicketDuplicates),
);
router.post(
  "/:id/duplicates/:candidateId",
  requireRole("AGENT", "ADMIN"),
  idRule,
  param("candidateId").isMongoId().withMessage("Candidate ticket ID is invalid"),
  body("decision").isIn(["confirmed", "dismissed"]).withMessage("Decision must be confirmed or dismissed"),
  validate,
  asyncHandler(duplicateController.decideDuplicate),
);
router.get("/summary", asyncHandler(ticketController.ticketSummary));
router.get("/:id/comments", idRule, validate, asyncHandler(ticketController.listComments));
router.post("/:id/comments", commentRules, validate, asyncHandler(ticketController.addComment));
router.get("/:id/activity", idRule, validate, asyncHandler(ticketController.listActivity));
router.get("/:id/feedback", idRule, validate, asyncHandler(feedbackController.getTicketFeedback));
router.post(
  "/:id/feedback",
  idRule,
  body("rating").isInt({ min: 1, max: 5 }).withMessage("Rating must be an integer from 1 to 5"),
  body("comment").optional().trim().isLength({ max: 2000 }).withMessage("Feedback cannot exceed 2000 characters"),
  validate,
  asyncHandler(feedbackController.submitTicketFeedback),
);
router.get("/:id/follow", idRule, validate, asyncHandler(ticketController.getFollowState));
router.post("/:id/follow", idRule, validate, asyncHandler(ticketController.followTicket));
router.delete("/:id/follow", idRule, validate, asyncHandler(ticketController.unfollowTicket));
router.post("/:id/reopen", reopenRules, validate, asyncHandler(ticketController.reopenIncident));
router.patch(
  "/:id/status",
  requireRole("ADMIN", "AGENT"),
  statusRules,
  validate,
  asyncHandler(ticketController.updateStatus),
);
router.patch(
  "/:id/assign",
  requireRole("ADMIN"),
  assignRules,
  validate,
  asyncHandler(ticketController.assignTicket),
);
router.patch(
  "/:id/claim",
  requireRole("AGENT", "ADMIN"),
  idRule,
  validate,
  asyncHandler(ticketController.claimTicket),
);
router.patch(
  "/:id/approval",
  requireRole("ADMIN"),
  idRule,
  body("decision").isIn(["Approved", "Rejected"]).withMessage("Decision must be Approved or Rejected"),
  body("note").optional().trim().isLength({ max: 500 }).withMessage("Note cannot exceed 500 characters"),
  validate,
  asyncHandler(catalogController.decideServiceApproval),
);
router.patch(
  "/:id/classification",
  requireRole("ADMIN"),
  classificationRules,
  validate,
  asyncHandler(ticketController.updateClassification),
);
router.patch(
  "/:id/major-incident",
  requireRole("ADMIN"),
  majorIncidentRules,
  validate,
  asyncHandler(ticketController.declareMajorIncident),
);
router.patch(
  "/:id/escalate",
  requireRole("ADMIN"),
  escalateRules,
  validate,
  asyncHandler(ticketController.escalateIncident),
);
router.patch(
  "/:id/sla/pause",
  requireRole("ADMIN"),
  slaPauseRules,
  validate,
  asyncHandler(ticketController.pauseTicketSla),
);
router.patch(
  "/:id/sla/resume",
  requireRole("ADMIN"),
  idRule,
  validate,
  asyncHandler(ticketController.resumeTicketSla),
);
router.post(
  "/:id/related",
  requireRole("ADMIN"),
  relatedIncidentRules,
  validate,
  asyncHandler(ticketController.linkRelatedIncident),
);
router.delete(
  "/:id/related/:relatedId",
  requireRole("ADMIN"),
  unlinkRelatedRules,
  validate,
  asyncHandler(ticketController.unlinkRelatedIncident),
);
router.post(
  "/:id/knowledge-articles",
  requireRole("AGENT", "ADMIN"),
  idRule,
  body("articleId").isMongoId().withMessage("Knowledge article ID is invalid"),
  validate,
  asyncHandler(ticketController.linkKnowledgeArticle),
);
router.delete(
  "/:id/knowledge-articles/:articleId",
  requireRole("AGENT", "ADMIN"),
  idRule,
  param("articleId").isMongoId().withMessage("Knowledge article ID is invalid"),
  validate,
  asyncHandler(ticketController.unlinkKnowledgeArticle),
);
router
  .route("/:id")
  .get(idRule, validate, asyncHandler(ticketController.getTicket))
  .put(updateTicketRules, validate, asyncHandler(ticketController.updateTicket))
  .delete(idRule, validate, asyncHandler(ticketController.cancelTicket));

module.exports = router;
