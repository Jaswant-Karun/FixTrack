const User = require("../models/User");
const { Ticket } = require("../models/Ticket");
const Activity = require("../models/Activity");
const { SLABreach } = require("../models/SLABreach");
const { sendSuccess } = require("../utils/responses");
const { getPolicyMap, computeTicketSlaSnapshot, attachSlaSnapshot } = require("../services/slaService");
const { recordAudit } = require("../services/auditLogService");

async function dashboard(_req, res) {
  const [
    total,
    totalUsers,
    byStatus,
    criticalTickets,
    criticalAlerts,
    majorIncidents,
    majorIncidentCount,
    sev1Active,
    escalatedActive,
    byCategory,
    byAssignee,
    unassigned,
    recentActivity,
    activeTicketsForSla,
    policyMap,
    unacknowledgedBreaches,
  ] = await Promise.all([
    Ticket.countDocuments(),
    User.countDocuments(),
    Ticket.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Ticket.countDocuments({ priority: "Critical", status: { $nin: ["Resolved", "Closed", "Cancelled"] } }),
    Ticket.find({ priority: "Critical", status: { $nin: ["Resolved", "Closed", "Cancelled"] } })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate("createdBy", "name email")
      .populate("assignedTo", "name"),
    Ticket.find({ isMajorIncident: true, status: { $in: ["Open", "In Progress"] } })
      .sort({ majorIncidentDeclaredAt: -1, createdAt: -1 })
      .limit(5)
      .populate("createdBy", "name email")
      .populate("assignedTo", "name")
      .populate("majorIncidentDeclaredBy", "name"),
    Ticket.countDocuments({ isMajorIncident: true, status: { $in: ["Open", "In Progress"] } }),
    Ticket.countDocuments({ severity: "SEV-1", status: { $in: ["Open", "In Progress"] } }),
    Ticket.countDocuments({ escalationLevel: { $gte: 1 }, status: { $in: ["Open", "In Progress"] } }),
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
    Ticket.find({ status: { $in: ["Open", "In Progress"] } })
      .select("ticketNumber title priority severity status createdAt updatedAt firstResponseAt resolvedAt closedAt approvalStatus assignedTo sla")
      .populate("assignedTo", "name email"),
    getPolicyMap(),
    SLABreach.countDocuments({ acknowledged: false }),
  ]);

  const now = new Date();
  let slaAtRisk = 0;
  let slaBreached = 0;
  const slaAlerts = [];
  for (const active of activeTicketsForSla) {
    const snap = computeTicketSlaSnapshot(active, policyMap.get(active.priority), now);
    if (snap?.overallStatus === "Breached" || snap?.overallStatus === "At Risk") {
      if (snap.overallStatus === "Breached") slaBreached += 1;
      else slaAtRisk += 1;
      if (slaAlerts.length < 6) {
        slaAlerts.push({
          _id: active._id,
          ticketNumber: active.ticketNumber,
          title: active.title,
          priority: active.priority,
          status: active.status,
          assignedTo: active.assignedTo,
          slaSnapshot: snap,
        });
      }
    }
  }

  const statusCounts = Object.fromEntries(byStatus.map(({ _id, count }) => [_id, count]));
  return sendSuccess(res, {
    summary: {
      total,
      open: statusCounts.Open || 0,
      inProgress: statusCounts["In Progress"] || 0,
      resolved: statusCounts.Resolved || 0,
      critical: criticalTickets,
      majorIncidents: majorIncidentCount,
      sev1Active,
      escalatedActive,
      slaAtRisk,
      slaBreached,
      unacknowledgedBreaches,
      totalUsers,
    },
    criticalAlerts: criticalAlerts.map((t) => attachSlaSnapshot(t, policyMap, now)),
    majorIncidents: majorIncidents.map((t) => attachSlaSnapshot(t, policyMap, now)),
    slaAlerts,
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
  if (req.query.role && ["USER", "AGENT", "ADMIN"].includes(req.query.role)) filter.role = req.query.role;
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
  const userIds = users.map((user) => user._id);
  const counts = userIds.length
    ? await Ticket.aggregate([
        { $match: { createdBy: { $in: userIds } } },
        { $group: { _id: "$createdBy", count: { $sum: 1 } } },
      ])
    : [];
  const countByUser = new Map(counts.map(({ _id, count }) => [_id.toString(), count]));
  const usersWithCounts = users.map((user) => ({
    ...user.toJSON(),
    ticketCount: countByUser.get(user._id.toString()) || 0,
  }));
  return sendSuccess(res, { users: usersWithCounts }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function updateUserRole(req, res, next) {
  if (!["USER", "AGENT", "ADMIN"].includes(req.body.role)) {
    return next(Object.assign(new Error("Role must be USER, AGENT, or ADMIN"), { statusCode: 422 }));
  }
  if (req.params.id === req.user._id.toString() && req.body.role !== "ADMIN") {
    return next(Object.assign(new Error("You cannot remove your own administrator access"), { statusCode: 409 }));
  }
  const target = await User.findById(req.params.id);
  if (!target) return next(Object.assign(new Error("User not found"), { statusCode: 404 }));
  const previousRole = target.role;
  if (target.role === "ADMIN" && req.body.role === "USER") {
    const remainingAdmins = await User.countDocuments({ role: "ADMIN" });
    if (remainingAdmins <= 1) {
      return next(Object.assign(new Error("At least one administrator must remain"), { statusCode: 409 }));
    }
  }
  target.role = req.body.role;
  await target.save();
  if (previousRole !== target.role) {
    await recordAudit({
      actor: req.user,
      action: "user.role_changed",
      resourceType: "user",
      resourceId: target._id,
      before: { role: previousRole },
      after: { role: target.role },
    });
  }
  return sendSuccess(res, { user: target });
}

function buildDateRangeFilter(createdFrom, createdTo) {
  if (!createdFrom && !createdTo) return {};
  const range = {};
  if (createdFrom) {
    range.$gte = new Date(createdFrom);
  }
  if (createdTo) {
    const end = new Date(createdTo);
    if (/^\d{4}-\d{2}-\d{2}$/.test(createdTo)) {
      end.setUTCHours(23, 59, 59, 999);
    }
    range.$lte = end;
  }
  return { createdAt: range };
}

async function analytics(req, res) {
  const { createdFrom = "", createdTo = "" } = req.query;
  const baseFilter = buildDateRangeFilter(createdFrom, createdTo);
  const trendCreatedFilter =
    createdFrom || createdTo
      ? baseFilter
      : { createdAt: { $gte: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000) } };
  const resolvedRangeFilter = {
    ...baseFilter,
    resolvedAt: { $ne: null },
    $expr: { $gte: ["$resolvedAt", "$createdAt"] },
  };
  const resolutionTrendFilter =
    createdFrom || createdTo
      ? resolvedRangeFilter
      : {
          resolvedAt: { $gte: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000) },
          $expr: { $gte: ["$resolvedAt", "$createdAt"] },
        };

  const [
    total,
    critical,
    ticketsByDay,
    resolutionsByDay,
    priorities,
    statuses,
    categories,
    resolutionStats,
    workload,
    unassigned,
  ] = await Promise.all([
    Ticket.countDocuments(baseFilter),
    Ticket.countDocuments({ ...baseFilter, priority: "Critical" }),
    Ticket.aggregate([
      { $match: trendCreatedFilter },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Ticket.aggregate([
      { $match: resolutionTrendFilter },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$resolvedAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Ticket.aggregate([
      { $match: baseFilter },
      { $group: { _id: "$priority", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Ticket.aggregate([
      { $match: baseFilter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Ticket.aggregate([
      { $match: baseFilter },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Ticket.aggregate([
      { $match: resolvedRangeFilter },
      {
        $group: {
          _id: null,
          avgMs: { $avg: { $subtract: ["$resolvedAt", "$createdAt"] } },
          count: { $sum: 1 },
        },
      },
    ]),
    Ticket.aggregate([
      { $match: { ...baseFilter, assignedTo: { $ne: null }, status: { $in: ["Open", "In Progress"] } } },
      { $group: { _id: "$assignedTo", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
      { $unwind: "$user" },
      { $project: { _id: 0, name: "$user.name", count: 1 } },
    ]),
    Ticket.countDocuments({ ...baseFilter, assignedTo: null, status: { $in: ["Open", "In Progress"] } }),
  ]);

  const statusCounts = Object.fromEntries(statuses.map(({ _id, count }) => [_id, count]));
  const resolutionSummary = resolutionStats[0];
  const avgResolutionHours =
    resolutionSummary && resolutionSummary.count > 0
      ? Number((resolutionSummary.avgMs / 3600000).toFixed(1))
      : null;

  return sendSuccess(res, {
    summary: {
      total,
      open: statusCounts.Open || 0,
      inProgress: statusCounts["In Progress"] || 0,
      resolved: statusCounts.Resolved || 0,
      closed: statusCounts.Closed || 0,
      critical,
      avgResolutionHours,
      resolvedWithDurationCount: resolutionSummary?.count || 0,
    },
    ticketsByDay: ticketsByDay.map(({ _id, count }) => ({ date: _id, count })),
    resolutionsByDay: resolutionsByDay.map(({ _id, count }) => ({ date: _id, count })),
    priorities: priorities.map(({ _id, count }) => ({ name: _id, value: count })),
    statuses: statuses.map(({ _id, count }) => ({ name: _id, value: count })),
    categories: categories.map(({ _id, count }) => ({ name: _id, value: count })),
    workload,
    unassigned,
  });
}

module.exports = { dashboard, listUsers, updateUserRole, analytics };
