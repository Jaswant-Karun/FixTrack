const mongoose = require("mongoose");
const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const Activity = require("../models/Activity");
const { sendSuccess } = require("../utils/responses");

async function dashboard(_req, res) {
  const [total, byStatus, criticalTickets, byCategory, byAssignee, unassigned, recentActivity] =
    await Promise.all([
      Ticket.countDocuments(),
      Ticket.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Ticket.countDocuments({ priority: "Critical", status: { $nin: ["Resolved", "Closed", "Cancelled"] } }),
      Ticket.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      Ticket.aggregate([
        { $match: { assignedTo: { $ne: null }, status: { $in: ["Open", "In Progress"] } } },
        { $group: { _id: "$assignedTo", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
        { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
        { $unwind: "$user" },
        { $project: { _id: 0, user: { _id: "$user._id", name: "$user.name" }, count: 1 } },
      ]),
      Ticket.countDocuments({ assignedTo: null, status: { $in: ["Open", "In Progress"] } }),
      Activity.find()
        .sort({ createdAt: -1 })
        .limit(10)
        .populate("performedBy", "name role")
        .populate("ticket", "ticketNumber title"),
    ]);

  const statusCounts = Object.fromEntries(byStatus.map(({ _id, count }) => [_id, count]));
  return sendSuccess(res, {
    summary: {
      total,
      open: statusCounts.Open || 0,
      inProgress: statusCounts["In Progress"] || 0,
      resolved: statusCounts.Resolved || 0,
      critical: criticalTickets,
    },
    statusDistribution: byStatus.map(({ _id, count }) => ({ name: _id, value: count })),
    categoryDistribution: byCategory.map(({ _id, count }) => ({ name: _id, value: count })),
    workload: byAssignee,
    unassigned,
    recentActivity,
  });
}

async function listUsers(req, res) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = {};
  if (req.query.role && ["USER", "ADMIN"].includes(req.query.role)) filter.role = req.query.role;
  if (req.query.search?.trim()) {
    const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: new RegExp(escaped, "i") },
      { email: new RegExp(escaped, "i") },
    ];
  }
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  return sendSuccess(res, { users }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function updateUserRole(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(Object.assign(new Error("User ID is invalid"), { statusCode: 422 }));
  }
  if (!["USER", "ADMIN"].includes(req.body.role)) {
    return next(Object.assign(new Error("Role must be USER or ADMIN"), { statusCode: 422 }));
  }
  if (req.params.id === req.user._id.toString() && req.body.role !== "ADMIN") {
    return next(Object.assign(new Error("You cannot remove your own administrator access"), { statusCode: 409 }));
  }
  const target = await User.findById(req.params.id);
  if (!target) return next(Object.assign(new Error("User not found"), { statusCode: 404 }));
  if (target.role === "ADMIN" && req.body.role === "USER") {
    const remainingAdmins = await User.countDocuments({ role: "ADMIN" });
    if (remainingAdmins <= 1) {
      return next(Object.assign(new Error("At least one administrator must remain"), { statusCode: 409 }));
    }
  }
  target.role = req.body.role;
  await target.save();
  return sendSuccess(res, { user: target });
}

async function analytics(_req, res) {
  const [ticketsByDay, priorities, statuses] = await Promise.all([
    Ticket.aggregate([
      { $match: { createdAt: { $gte: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Ticket.aggregate([{ $group: { _id: "$priority", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Ticket.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  return sendSuccess(res, {
    ticketsByDay: ticketsByDay.map(({ _id, count }) => ({ date: _id, count })),
    priorities: priorities.map(({ _id, count }) => ({ name: _id, value: count })),
    statuses: statuses.map(({ _id, count }) => ({ name: _id, value: count })),
  });
}

module.exports = { dashboard, listUsers, updateUserRole, analytics };
