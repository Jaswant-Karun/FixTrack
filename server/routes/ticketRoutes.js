const express = require("express");
const { body } = require("express-validator");
const ticketController = require("../controllers/ticketController");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const {
  idRule,
  createTicketRules,
  updateTicketRules,
  statusRules,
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
router
  .route("/:id")
  .get(idRule, validate, asyncHandler(ticketController.getTicket))
  .put(updateTicketRules, validate, asyncHandler(ticketController.updateTicket))
  .delete(idRule, validate, asyncHandler(ticketController.cancelTicket));

module.exports = router;
