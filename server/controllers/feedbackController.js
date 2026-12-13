const mongoose = require("mongoose");
const Feedback = require("../models/Feedback");
const { Ticket } = require("../models/Ticket");
const { sendSuccess } = require("../utils/responses");

function httpError(message, statusCode) {
  return Object.assign(new Error(message), { statusCode });
}

function requesterOwnsTicket(ticket, user) {
  return ticket.createdBy.toString() === user._id.toString();
}

async function getTicketFeedback(req, res) {
  const ticket = await Ticket.findById(req.params.id).select("createdBy");
  if (!ticket) throw httpError("Ticket not found", 404);
  if (req.user.role !== "ADMIN" && !requesterOwnsTicket(ticket, req.user)) {
    throw httpError("You may only view feedback for your own tickets", 403);
  }

  const feedback = await Feedback.findOne({ ticket: ticket._id })
    .populate("submittedBy", "name")
    .populate("agent", "name");
  return sendSuccess(res, { feedback });
}

async function submitTicketFeedback(req, res) {
  const ticket = await Ticket.findById(req.params.id).select("createdBy assignedTo status");
  if (!ticket) throw httpError("Ticket not found", 404);
  if (!requesterOwnsTicket(ticket, req.user)) {
    throw httpError("You may only submit feedback for your own tickets", 403);
  }
  if (!["Resolved", "Closed"].includes(ticket.status)) {
    throw httpError("Feedback can only be submitted after a ticket is resolved", 409);
  }

  const feedback = await Feedback.create({
    ticket: ticket._id,
    submittedBy: req.user._id,
    agent: ticket.assignedTo || null,
    rating: Number(req.body.rating),
    comment: req.body.comment || "",
  });
  return sendSuccess(res, { feedback }, 201);
}

function dateRangeFilter(from, to) {
  const range = {};
  if (from) range.$gte = new Date(from);
  if (to) {
    const end = new Date(to);
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) end.setUTCHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return Object.keys(range).length ? { submittedAt: range } : {};
}

async function adminFeedbackOverview(req, res) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = dateRangeFilter(req.query.from, req.query.to);
  if (req.query.agent) {
    if (!mongoose.isValidObjectId(req.query.agent)) throw httpError("Agent ID is invalid", 422);
    filter.agent = new mongoose.Types.ObjectId(req.query.agent);
  }
  const agentReportFilter = { ...filter };
  if (!agentReportFilter.agent) agentReportFilter.agent = { $ne: null };

  const [feedback, total, summary, distribution, trends, agentReports] = await Promise.all([
    Feedback.find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("ticket", "ticketNumber title status")
      .populate("submittedBy", "name email")
      .populate("agent", "name email"),
    Feedback.countDocuments(filter),
    Feedback.aggregate([
      { $match: filter },
      { $group: { _id: null, count: { $sum: 1 }, averageRating: { $avg: "$rating" } } },
    ]),
    Feedback.aggregate([
      { $match: filter },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Feedback.aggregate([
      { $match: filter },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$submittedAt" } },
          count: { $sum: 1 },
          averageRating: { $avg: "$rating" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Feedback.aggregate([
      { $match: agentReportFilter },
      {
        $group: {
          _id: "$agent",
          count: { $sum: 1 },
          averageRating: { $avg: "$rating" },
        },
      },
      { $sort: { averageRating: -1, count: -1 } },
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "agent" } },
      { $unwind: "$agent" },
      {
        $project: {
          _id: 0,
          agent: { _id: "$agent._id", name: "$agent.name", email: "$agent.email" },
          count: 1,
          averageRating: { $round: ["$averageRating", 2] },
        },
      },
    ]),
  ]);
  const summaryRow = summary[0];

  return sendSuccess(
    res,
    {
      summary: {
        count: summaryRow?.count || 0,
        averageRating: summaryRow ? Number(summaryRow.averageRating.toFixed(2)) : null,
      },
      distribution: distribution.map(({ _id, count }) => ({ rating: _id, count })),
      trends: trends.map(({ _id, count, averageRating }) => ({
        month: _id,
        count,
        averageRating: Number(averageRating.toFixed(2)),
      })),
      agentReports: agentReports.map(({ agent, count, averageRating }) => ({
        agent,
        count,
        averageRating,
      })),
      feedback,
    },
    200,
    { page, limit, total, pages: Math.ceil(total / limit) },
  );
}

module.exports = { getTicketFeedback, submitTicketFeedback, adminFeedbackOverview };
