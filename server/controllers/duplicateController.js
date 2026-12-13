const { Asset } = require("../models/Asset");
const DuplicateSuggestion = require("../models/DuplicateSuggestion");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");
const {
  findDuplicateMatches,
  listStoredSuggestions,
} = require("../services/duplicateIncidentService");
const { loadAccessibleTicket } = require("./ticketController");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function validateAsset(assetId, user) {
  if (!assetId) return null;
  const filter = { _id: assetId, status: { $nin: ["Retired", "Lost"] } };
  if (user.role === "USER") filter.assignedUser = user._id;
  const asset = await Asset.findOne(filter).select("_id");
  if (!asset) throw httpError("Choose an asset you are allowed to link to a ticket", 422);
  return asset._id;
}

async function checkDuplicates(req, res) {
  const asset = await validateAsset(req.body.assetId, req.user);
  const matches = await findDuplicateMatches(
    {
      title: req.body.title,
      description: req.body.description,
      category: req.body.category,
      asset,
      createdAt: new Date(),
    },
    req.user,
  );
  return sendSuccess(res, {
    matches: matches.map(({ ticket, score, reasons }) => ({
      ticket: {
        _id: ticket._id,
        ticketNumber: ticket.ticketNumber,
        title: ticket.title,
        category: ticket.category,
        status: ticket.status,
        createdAt: ticket.createdAt,
      },
      score,
      reasons,
    })),
  });
}

async function getTicketDuplicates(req, res) {
  const ticket = await loadAccessibleTicket(req.params.id, req.user);
  if (ticket.type !== "Incident") return sendSuccess(res, { suggestions: [] });
  await findDuplicateMatches(ticket, req.user, { persist: true });
  const suggestions = await listStoredSuggestions(ticket._id);
  return sendSuccess(res, { suggestions });
}

async function decideDuplicate(req, res) {
  const ticket = await loadAccessibleTicket(req.params.id, req.user);
  const candidate = await loadAccessibleTicket(req.params.candidateId, req.user);
  if (ticket.type !== "Incident" || candidate.type !== "Incident") {
    throw httpError("Duplicate suggestions are only available for incidents", 422);
  }
  const [leftTicket, rightTicket] = [ticket._id.toString(), candidate._id.toString()].sort();
  const suggestion = await DuplicateSuggestion.findOne({ leftTicket, rightTicket });
  if (!suggestion) throw httpError("Duplicate suggestion not found", 404);
  if (suggestion.status !== "suggested") {
    throw httpError("This duplicate suggestion has already been decided", 409);
  }

  const decision = req.body.decision;
  const previous = { status: suggestion.status, decidedBy: suggestion.decidedBy };
  suggestion.status = decision;
  suggestion.decidedBy = req.user._id;
  suggestion.decidedAt = new Date();
  await suggestion.save();
  await recordAudit({
    actor: req.user,
    action: `duplicate_suggestion.${decision}`,
    resourceType: "duplicate_suggestion",
    resourceId: suggestion._id,
    before: previous,
    after: { status: suggestion.status, decidedBy: suggestion.decidedBy },
  });

  return sendSuccess(res, {
    suggestion: {
      _id: suggestion._id,
      status: suggestion.status,
      decidedBy: { _id: req.user._id, name: req.user.name },
      decidedAt: suggestion.decidedAt,
    },
  });
}

module.exports = { checkDuplicates, getTicketDuplicates, decideDuplicate };
