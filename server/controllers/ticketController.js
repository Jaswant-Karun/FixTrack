const { Ticket } = require("../models/Ticket");
const User = require("../models/User");
const Comment = require("../models/Comment");
const Activity = require("../models/Activity");
const { sendSuccess, recordActivity } = require("../utils/responses");

const userId = (user) => user._id.toString();
const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function loadAccessibleTicket(id, user) {
  const ticket = await Ticket.findById(id)
    .populate("createdBy", "name email role")
    .populate("assignedTo", "name email role");
  if (!ticket) throw httpError("Ticket not found", 404);
  const isAllowed =
    user.role === "ADMIN" ||
    ticket.createdBy._id.toString() === userId(user) ||
    ticket.assignedTo?._id.toString() === userId(user);
  if (!isAllowed) throw httpError("Ticket not found", 404);
  return ticket;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function createTicket(req, res) {
  const ticket = await Ticket.create({
    title: req.body.title,
    description: req.body.description,
    category: req.body.category,
    priority: req.body.priority || "Medium",
    createdBy: req.user._id,
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "created",
    newValue: ticket.ticketNumber,
  });
  await ticket.populate("createdBy", "name email role");
  return sendSuccess(res, { ticket }, 201);
}

async function listTickets(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filter = {};
  if (req.user.role !== "ADMIN") {
    filter.$or = [{ createdBy: req.user._id }, { assignedTo: req.user._id }];
  }
  for (const field of ["status", "category", "priority"]) {
    if (req.query[field]) filter[field] = req.query[field];
  }
  if (req.query.assignedTo && req.user.role === "ADMIN") {
    filter.assignedTo = req.query.assignedTo === "unassigned" ? null : req.query.assignedTo;
  }
  if (req.query.createdFrom || req.query.createdTo) {
    filter.createdAt = {};
    if (req.query.createdFrom) {
      filter.createdAt.$gte = new Date(req.query.createdFrom);
    }
    if (req.query.createdTo) {
      const end = new Date(req.query.createdTo);
      if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.createdTo)) {
        end.setUTCHours(23, 59, 59, 999);
      }
      filter.createdAt.$lte = end;
    }
  }
  if (req.query.search?.trim()) {
    const expression = new RegExp(escapeRegex(req.query.search.trim()), "i");
    const search = [{ title: expression }, { description: expression }, { ticketNumber: expression }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: search }];
      delete filter.$or;
    } else {
      filter.$or = search;
    }
  }

  const sortableFields = ["createdAt", "updatedAt", "ticketNumber", "title", "priority", "status"];
  const sortBy = sortableFields.includes(req.query.sortBy) ? req.query.sortBy : "createdAt";
  const sortDirection = req.query.order === "asc" ? 1 : -1;
  const skip = (page - 1) * limit;

  const ticketsPromise = sortBy === "priority"
    ? Ticket.aggregate([
        { $match: filter },
        {
          $addFields: {
            priorityRank: {
              $switch: {
                branches: [
                  { case: { $eq: ["$priority", "Critical"] }, then: 4 },
                  { case: { $eq: ["$priority", "High"] }, then: 3 },
                  { case: { $eq: ["$priority", "Medium"] }, then: 2 },
                  { case: { $eq: ["$priority", "Low"] }, then: 1 },
                ],
                default: 0,
              },
            },
          },
        },
        { $sort: { priorityRank: sortDirection, createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
        { $lookup: { from: "users", localField: "createdBy", foreignField: "_id", as: "createdBy" } },
        { $unwind: { path: "$createdBy", preserveNullAndEmptyArrays: true } },
        { $lookup: { from: "users", localField: "assignedTo", foreignField: "_id", as: "assignedTo" } },
        { $unwind: { path: "$assignedTo", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            priorityRank: 0,
            "createdBy.password": 0,
            "createdBy.__v": 0,
            "createdBy.role": 0,
            "createdBy.createdAt": 0,
            "assignedTo.password": 0,
            "assignedTo.__v": 0,
            "assignedTo.role": 0,
            "assignedTo.createdAt": 0,
          },
        },
      ])
    : Ticket.find(filter)
        .sort({ [sortBy]: sortDirection })
        .skip(skip)
        .limit(limit)
        .populate("createdBy", "name email")
        .populate("assignedTo", "name email");

  const [tickets, total] = await Promise.all([ticketsPromise, Ticket.countDocuments(filter)]);
  return sendSuccess(res, { tickets }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function ticketSummary(req, res) {
  const filter = req.user.role === "ADMIN"
    ? {}
    : { $or: [{ createdBy: req.user._id }, { assignedTo: req.user._id }] };
  const [total, grouped, accessibleTicketIds] = await Promise.all([
    Ticket.countDocuments(filter),
    Ticket.aggregate([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Ticket.find(filter).distinct("_id"),
  ]);
  const recentActivity = accessibleTicketIds.length
    ? await Activity.find({ ticket: { $in: accessibleTicketIds } })
        .sort({ createdAt: -1 })
        .limit(8)
        .populate("performedBy", "name role")
        .populate("ticket", "ticketNumber title")
    : [];
  const byStatus = Object.fromEntries(grouped.map(({ _id, count }) => [_id, count]));
  return sendSuccess(res, {
    total,
    open: byStatus.Open || 0,
    inProgress: byStatus["In Progress"] || 0,
    resolved: byStatus.Resolved || 0,
    cancelled: byStatus.Cancelled || 0,
    recentActivity,
  });
}

async function getTicket(req, res) {
  const ticket = await loadAccessibleTicket(req.params.id, req.user);
  return sendSuccess(res, { ticket });
}

async function updateTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const isAdmin = req.user.role === "ADMIN";
  if (!isAdmin && ticket.createdBy.toString() !== userId(req.user)) {
    throw httpError("Ticket not found", 404);
  }
  if (!isAdmin && ticket.status !== "Open") {
    throw httpError("Only open tickets can be edited", 409);
  }

  const fields = ["title", "description", "category"];
  if (isAdmin) fields.push("priority", "resolutionDetails");
  const previousPriority = ticket.priority;
  const previousResolution = ticket.resolutionDetails;
  const previousDetails = {
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
  };
  for (const field of fields) {
    if (req.body[field] !== undefined) ticket[field] = req.body[field];
  }
  await ticket.save();
  if (ticket.priority !== previousPriority) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "priority_changed",
      previousValue: previousPriority,
      newValue: ticket.priority,
    });
  }
  if (ticket.resolutionDetails !== previousResolution) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "resolved",
      previousValue: previousResolution || "No resolution recorded",
      newValue: ticket.resolutionDetails || "Resolution cleared",
    });
  }
  const detailsChanged = ["title", "description", "category"].some(
    (field) => previousDetails[field] !== ticket[field],
  );
  if (detailsChanged) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "updated",
      newValue: "Ticket details updated",
    });
  }
  await ticket.populate("createdBy", "name email role");
  await ticket.populate("assignedTo", "name email role");
  return sendSuccess(res, { ticket });
}

async function cancelTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (req.user.role !== "ADMIN" && ticket.createdBy.toString() !== userId(req.user)) {
    throw httpError("Ticket not found", 404);
  }
  if (ticket.status !== "Open") throw httpError("Only open tickets can be cancelled", 409);
  ticket.status = "Cancelled";
  await ticket.save();
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "status_changed",
    previousValue: "Open",
    newValue: "Cancelled",
  });
  return sendSuccess(res, { ticket });
}

async function updateStatus(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const nextStatus = req.body.status;
  if (req.user.role !== "ADMIN") {
    if (
      nextStatus !== "Cancelled" ||
      ticket.createdBy.toString() !== userId(req.user) ||
      ticket.status !== "Open"
    ) {
      throw httpError("You may only cancel your own open tickets", 403);
    }
  }
  if (nextStatus === "Resolved" && !req.body.resolutionDetails?.trim() && !ticket.resolutionDetails) {
    throw httpError("Resolution details are required when resolving a ticket", 422);
  }
  if (ticket.status === nextStatus) return sendSuccess(res, { ticket });

  const previousStatus = ticket.status;
  ticket.status = nextStatus;
  if (nextStatus === "Resolved" && !ticket.resolvedAt) {
    ticket.resolvedAt = new Date();
  } else if (nextStatus === "Open" || nextStatus === "In Progress") {
    ticket.resolvedAt = null;
  }
  if (req.body.resolutionDetails?.trim()) {
    ticket.resolutionDetails = req.body.resolutionDetails.trim();
  }
  await ticket.save();
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: nextStatus === "Resolved" ? "resolved" : "status_changed",
    previousValue: previousStatus,
    newValue: nextStatus,
  });
  return sendSuccess(res, { ticket });
}

async function assignTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const assignedTo = req.body.assignedTo || null;
  const previousAssignee = ticket.assignedTo ? await User.findById(ticket.assignedTo) : null;
  let assignee = null;
  if (assignedTo) {
    assignee = await User.findById(assignedTo);
    if (!assignee) throw httpError("Assignee account not found", 404);
    if (assignee.role !== "ADMIN") throw httpError("Assignee must be an administrator", 422);
  }
  const previousValue = previousAssignee?.name || "Unassigned";
  const newValue = assignedTo?.toString() || "";
  if ((ticket.assignedTo?.toString() || "") === newValue) return sendSuccess(res, { ticket });
  ticket.assignedTo = assignedTo;
  await ticket.save();
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "assigned",
    previousValue,
    newValue: assignee?.name || "Unassigned",
  });
  await ticket.populate("assignedTo", "name email");
  return sendSuccess(res, { ticket });
}

async function listComments(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const comments = await Comment.find({ ticket: req.params.id })
    .sort({ createdAt: 1, _id: 1 })
    .populate("author", "name role");
  return sendSuccess(res, { comments });
}

async function addComment(req, res) {
  const ticket = await loadAccessibleTicket(req.params.id, req.user);
  if (["Closed", "Cancelled"].includes(ticket.status)) {
    throw httpError("Comments are disabled for closed or cancelled tickets", 409);
  }
  const comment = await Comment.create({
    ticket: ticket._id,
    author: req.user._id,
    content: req.body.content,
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "commented",
    newValue: "Added a comment",
  });
  await comment.populate("author", "name role");
  return sendSuccess(res, { comment }, 201);
}

async function listActivity(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const activity = await Activity.find({ ticket: req.params.id })
    .sort({ createdAt: -1, _id: -1 })
    .populate("performedBy", "name role");
  return sendSuccess(res, { activity });
}

module.exports = {
  createTicket,
  listTickets,
  ticketSummary,
  getTicket,
  updateTicket,
  cancelTicket,
  updateStatus,
  assignTicket,
  listComments,
  addComment,
  listActivity,
};
