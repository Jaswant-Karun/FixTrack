const express = require("express");
const ticketController = require("../controllers/ticketController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const {
  idRule,
  createTicketRules,
  listRules,
  classificationRules,
  majorIncidentRules,
  escalateRules,
  reopenRules,
  relatedIncidentRules,
  unlinkRelatedRules,
} = require("../validators/tickets");

const router = express.Router();
router.use(authenticate);

function enforceIncidentType(req, _res, next) {
  req.query.type = "Incident";
  return next();
}

router.get("/summary", asyncHandler(ticketController.ticketSummary));
router.get("/", enforceIncidentType, listRules, validate, asyncHandler(ticketController.listTickets));
router.post("/", createTicketRules, validate, asyncHandler(ticketController.createTicket));
router.get("/:id", idRule, validate, asyncHandler(ticketController.getTicket));
router.post("/:id/reopen", reopenRules, validate, asyncHandler(ticketController.reopenIncident));
router.patch("/:id/classification", requireRole("ADMIN"), classificationRules, validate, asyncHandler(ticketController.updateClassification));
router.patch("/:id/major-incident", requireRole("ADMIN"), majorIncidentRules, validate, asyncHandler(ticketController.declareMajorIncident));
router.patch("/:id/escalate", requireRole("ADMIN"), escalateRules, validate, asyncHandler(ticketController.escalateIncident));
router.post("/:id/related", requireRole("ADMIN"), relatedIncidentRules, validate, asyncHandler(ticketController.linkRelatedIncident));
router.delete("/:id/related/:relatedId", requireRole("ADMIN"), unlinkRelatedRules, validate, asyncHandler(ticketController.unlinkRelatedIncident));

module.exports = router;
