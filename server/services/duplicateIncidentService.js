const DuplicateSuggestion = require("../models/DuplicateSuggestion");
const { Ticket } = require("../models/Ticket");
const { getAgentTeamIds } = require("./teamService");

const WINDOW_DAYS = 90;
const MAX_CANDIDATES = 500;
const MAX_SUGGESTIONS = 10;
const MIN_TEXT_SIMILARITY = 0.3;
const MIN_MATCH_SCORE = 0.35;

function tokens(value = "") {
  return new Set(
    value
      .normalize("NFKC")
      .toLocaleLowerCase("en")
      .match(/[\p{L}\p{N}]+/gu) || [],
  );
}

function jaccardSimilarity(left, right) {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) intersection += 1;
  }
  return intersection / (left.size + right.size - intersection);
}

function idOf(reference) {
  return reference?._id?.toString() || reference?.toString() || "";
}

function ticketSimilarity(source, candidate) {
  const titleSimilarity = jaccardSimilarity(tokens(source.title), tokens(candidate.title));
  const descriptionSimilarity = jaccardSimilarity(tokens(source.description), tokens(candidate.description));
  const textSimilarity = titleSimilarity * 0.6 + descriptionSimilarity * 0.4;
  if (textSimilarity < MIN_TEXT_SIMILARITY) return null;

  const sameCategory = Boolean(source.category && source.category === candidate.category);
  const sameAsset = Boolean(
    source.asset &&
      candidate.asset &&
      idOf(source.asset) === idOf(candidate.asset),
  );
  const reasons = [];
  if (titleSimilarity >= 0.25) reasons.push("Normalized title token overlap");
  if (descriptionSimilarity >= 0.25) reasons.push("Normalized description token overlap");
  if (sameCategory) reasons.push("Same category");
  if (sameAsset) reasons.push("Same related asset");

  const score = Math.min(1, textSimilarity + (sameCategory ? 0.08 : 0) + (sameAsset ? 0.12 : 0));
  return score >= MIN_MATCH_SCORE ? { score, reasons } : null;
}

function visibleTicketScope(user, teamIds = []) {
  if (user.role === "ADMIN") return {};
  if (user.role === "AGENT") {
    return {
      $or: [
        { createdBy: user._id },
        { assignedTo: user._id },
        ...(teamIds.length ? [{ team: { $in: teamIds } }] : []),
      ],
    };
  }
  return { createdBy: user._id };
}

function timeWindow(referenceDate) {
  const windowMs = WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const reference = new Date(referenceDate).getTime();
  const now = Date.now();
  return {
    $gte: new Date(Math.max(0, reference - windowMs)),
    $lte: new Date(Math.min(now, reference + windowMs)),
  };
}

async function findDuplicateMatches(source, user, { persist = false } = {}) {
  const teamIds = user.role === "AGENT" ? await getAgentTeamIds(user._id) : [];
  const candidates = await Ticket.find({
    ...visibleTicketScope(user, teamIds),
    _id: { $ne: source._id || null },
    type: "Incident",
    status: { $ne: "Cancelled" },
    createdAt: timeWindow(source.createdAt || new Date()),
  })
    .select("_id ticketNumber title description category asset status createdAt")
    .sort({ createdAt: -1, _id: -1 })
    .limit(MAX_CANDIDATES)
    .lean();

  const matches = candidates
    .map((candidate) => {
      const result = ticketSimilarity(source, candidate);
      return result ? { ticket: candidate, ...result } : null;
    })
    .filter(Boolean)
    .sort((left, right) => right.score - left.score || right.ticket.createdAt - left.ticket.createdAt)
    .slice(0, MAX_SUGGESTIONS);

  if (persist && source._id) {
    for (const match of matches) {
      const [leftTicket, rightTicket] = [source._id, match.ticket._id]
        .map((id) => id.toString())
        .sort()
        .map((id) => id);
      try {
        await DuplicateSuggestion.updateOne(
          { leftTicket, rightTicket },
          {
            $setOnInsert: {
              leftTicket,
              rightTicket,
              score: match.score,
              reasons: match.reasons,
              generatedBy: user._id,
            },
          },
          { upsert: true },
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
  }

  return matches;
}

function serializeSuggestion(suggestion, currentTicketId) {
  const leftId = suggestion.leftTicket?._id || suggestion.leftTicket;
  const rightId = suggestion.rightTicket?._id || suggestion.rightTicket;
  const candidateTicket =
    leftId.toString() === currentTicketId.toString() ? suggestion.rightTicket : suggestion.leftTicket;
  return {
    _id: suggestion._id,
    candidateTicket,
    score: suggestion.score,
    reasons: suggestion.reasons,
    status: suggestion.status,
    decidedBy: suggestion.decidedBy || null,
    decidedAt: suggestion.decidedAt || null,
  };
}

async function listStoredSuggestions(ticketId) {
  const suggestions = await DuplicateSuggestion.find({
    $or: [{ leftTicket: ticketId }, { rightTicket: ticketId }],
  })
    .sort({ score: -1, updatedAt: -1 })
    .populate({
      path: "leftTicket",
      select: "ticketNumber title category status createdAt",
    })
    .populate({
      path: "rightTicket",
      select: "ticketNumber title category status createdAt",
    })
    .populate("decidedBy", "name")
    .lean();
  return suggestions
    .filter((suggestion) => suggestion.leftTicket && suggestion.rightTicket)
    .map((suggestion) => serializeSuggestion(suggestion, ticketId));
}

module.exports = {
  WINDOW_DAYS,
  findDuplicateMatches,
  listStoredSuggestions,
  ticketSimilarity,
};
