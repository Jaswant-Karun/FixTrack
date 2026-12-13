const express = require("express");
const ticketController = require("../controllers/ticketController");
const { authenticate, requireRole } = require("../middleware/auth");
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

router.get("/summary", asyncHandler(ticketController.ticketSummary));
router.get("/:id/comments", idRule, validate, asyncHandler(ticketController.listComments));
router.post("/:id/comments", commentRules, validate, asyncHandler(ticketController.addComment));
router.get("/:id/activity", idRule, validate, asyncHandler(ticketController.listActivity));
router.post("/:id/reopen", reopenRules, validate, asyncHandler(ticketController.reopenIncident));
router.patch(
  "/:id/status",
  requireRole("ADMIN"),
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
router
  .route("/:id")
  .get(idRule, validate, asyncHandler(ticketController.getTicket))
  .put(updateTicketRules, validate, asyncHandler(ticketController.updateTicket))
  .delete(idRule, validate, asyncHandler(ticketController.cancelTicket));

module.exports = router;
