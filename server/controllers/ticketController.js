const { Ticket } = require("../models/Ticket");
const { Asset } = require("../models/Asset");
const User = require("../models/User");
const { Team } = require("../models/Team");
const Comment = require("../models/Comment");
const Activity = require("../models/Activity");
const KnowledgeArticle = require("../models/KnowledgeArticle");
const {
  notifyUsers,
  notifyTicketParticipants,
  notifyTicketTeams,
} = require("../services/notificationService");
const { sendSuccess, recordActivity } = require("../utils/responses");
const {
  derivePriorityFromAssessment,
  severityFromPriority,
  priorityFromSeverity,
} = require("../services/incidentService");
const {
  getPolicyMap,
  getPolicyForPriority,
  attachSlaSnapshot,
  applyTicketSlaSync,
  evaluateSingleTicketRules,
} = require("../services/slaService");
const { getAgentTeamIds } = require("../services/teamService");
const { recordAudit } = require("../services/auditLogService");
const { validateTicketCustomFields } = require("../services/ticketFieldService");
const {
  processTicketCreatedEvent,
  processTicketChangeEvents,
} = require("../services/automationService");

const userId = (user) => user._id.toString();
const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

function ticketAuditSnapshot(ticket) {
  const referenceId = (value) => value?._id?.toString() || value?.toString() || null;
  return {
    ticketNumber: ticket.ticketNumber,
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
    priority: ticket.priority,
    severity: ticket.severity,
    status: ticket.status,
    assignedTo: referenceId(ticket.assignedTo),
    team: referenceId(ticket.team),
    asset: referenceId(ticket.asset),
    knowledgeArticles: (ticket.knowledgeArticles || []).map(referenceId),
    resolutionDetails: ticket.resolutionDetails || "",
    isMajorIncident: Boolean(ticket.isMajorIncident),
    escalationLevel: ticket.escalationLevel || 0,
    customFields: ticket.customFields instanceof Map
      ? Object.fromEntries(ticket.customFields)
      : ticket.customFields || {},
  };
}

async function loadAccessibleTicket(id, user) {
  const ticket = await Ticket.findById(id)
    .populate("createdBy", "name email role")
    .populate("assignedTo", "name email role")
    .populate("team", "name categories assignmentStrategy leader")
    .populate("majorIncidentDeclaredBy", "name email")
    .populate("approvedBy", "name email")
    .populate("catalogItem", "title category approvalRequired estimatedFulfillment formFields")
    .populate({
      path: "knowledgeArticles",
      match: { status: "Published" },
      select: "title slug summary category",
    })
    .populate("asset", "assetTag name assetType category status")
    .populate("relatedIncidents", "ticketNumber title status severity priority");
  if (!ticket) throw httpError("Ticket not found", 404);
  let isAllowed =
    user.role === "ADMIN" ||
    ticket.createdBy._id.toString() === userId(user) ||
    ticket.assignedTo?._id.toString() === userId(user);
  if (!isAllowed && user.role === "AGENT" && ticket.team) {
    isAllowed = Boolean(
      await Team.exists({
        _id: ticket.team._id || ticket.team,
        $or: [{ members: user._id }, { leader: user._id }],
      }),
    );
  }
  if (!isAllowed) throw httpError("Ticket not found", 404);
  return ticket;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function resolveTicketAsset(assetId, user) {
  if (!assetId) return null;
  const filter = { _id: assetId, status: { $nin: ["Retired", "Lost"] } };
  if (user.role === "USER") filter.assignedUser = user._id;
  const asset = await Asset.findOne(filter).select("_id");
  if (!asset) {
    throw httpError(
      user.role === "USER"
        ? "Choose an available asset assigned to your account"
        : "Choose a valid asset that can be linked to a ticket",
      422,
    );
  }
  return asset;
}

async function createTicket(req, res) {
  const impact = req.body.impact || "Medium";
  const urgency = req.body.urgency || "Medium";
  const derivedPriority = req.body.priority || derivePriorityFromAssessment(impact, urgency);
  const severity =
    req.user.role === "ADMIN" && req.body.severity
      ? req.body.severity
      : severityFromPriority(derivedPriority);
  const asset = await resolveTicketAsset(req.body.assetId, req.user);
  const customFields = await validateTicketCustomFields(req.body.category, req.body.customFields);

  const ticket = await Ticket.create({
    type: req.body.type || "Incident",
    title: req.body.title,
    description: req.body.description,
    category: req.body.category,
    priority: derivedPriority,
    severity,
    impact,
    urgency,
    asset: asset?._id || null,
    customFields,
    createdBy: req.user._id,
  });
  await applyTicketSlaSync(ticket, { actor: req.user, recordFirstResponse: false });
  await recordAudit({
    actor: req.user,
    action: "ticket.created",
    resourceType: "ticket",
    resourceId: ticket._id,
    after: ticketAuditSnapshot(ticket),
  });
  const createdActivity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "created",
    newValue: `${ticket.ticketNumber} (${ticket.severity})`,
  });
  await processTicketCreatedEvent(ticket, `ticket-created:${createdActivity._id}`);
  await ticket.populate("createdBy", "name email role");
  await ticket.populate("asset", "assetTag name assetType category status");
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) }, 201);
}

async function listTickets(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filter = {};
  if (req.user.role === "USER") {
    filter.$or = [{ createdBy: req.user._id }, { assignedTo: req.user._id }];
  } else if (req.user.role === "AGENT") {
    const teamIds = await getAgentTeamIds(req.user._id);
    filter.$or = teamIds.length
      ? [{ createdBy: req.user._id }, { assignedTo: req.user._id }, { team: { $in: teamIds } }]
      : [{ createdBy: req.user._id }, { assignedTo: req.user._id }];
  }
  for (const field of ["type", "status", "category", "priority", "severity"]) {
    if (req.query[field]) filter[field] = req.query[field];
  }
  if (req.query.isMajorIncident === "true" || req.query.isMajorIncident === "false") {
    filter.isMajorIncident = req.query.isMajorIncident === "true";
  }
  if (req.query.escalationLevel !== undefined && req.query.escalationLevel !== "") {
    filter.escalationLevel = Number(req.query.escalationLevel);
  }
  if (req.query.assignedTo && ["ADMIN", "AGENT"].includes(req.user.role)) {
    filter.assignedTo = req.query.assignedTo === "unassigned" ? null : req.query.assignedTo;
  }
  if (req.query.team && ["ADMIN", "AGENT"].includes(req.user.role)) {
    filter.team = req.query.team === "unassigned" ? null : req.query.team;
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

  const sortableFields = ["createdAt", "updatedAt", "ticketNumber", "title", "priority", "severity", "status"];
  const sortBy = sortableFields.includes(req.query.sortBy) ? req.query.sortBy : "createdAt";
  const sortDirection = req.query.order === "asc" ? 1 : -1;
  const skip = (page - 1) * limit;

  const ticketsPromise = sortBy === "priority" || sortBy === "severity"
    ? Ticket.aggregate([
        { $match: filter },
        {
          $addFields: {
            priorityRank: sortBy === "severity"
              ? {
                  $switch: {
                    branches: [
                      { case: { $eq: ["$severity", "SEV-1"] }, then: 4 },
                      { case: { $eq: ["$severity", "SEV-2"] }, then: 3 },
                      { case: { $eq: ["$severity", "SEV-3"] }, then: 2 },
                      { case: { $eq: ["$severity", "SEV-4"] }, then: 1 },
                    ],
                    default: 0,
                  },
                }
              : {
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
        .populate("assignedTo", "name email role")
        .populate("team", "name");

  const [tickets, total, policyMap] = await Promise.all([
    ticketsPromise,
    Ticket.countDocuments(filter),
    getPolicyMap(),
  ]);
  const enrichedTickets = tickets.map((ticket) => attachSlaSnapshot(ticket, policyMap));
  return sendSuccess(res, { tickets: enrichedTickets }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function ticketSummary(req, res) {
  const filter = req.user.role === "ADMIN"
    ? {}
    : { $or: [{ createdBy: req.user._id }, { assignedTo: req.user._id }] };
  const [total, grouped, accessibleTicketIds, majorIncidents, sev1Count, escalatedCount, activeTickets, policyMap] = await Promise.all([
    Ticket.countDocuments(filter),
    Ticket.aggregate([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Ticket.find(filter).distinct("_id"),
    Ticket.find({
      ...filter,
      isMajorIncident: true,
      status: { $in: ["Open", "In Progress"] },
    })
      .sort({ majorIncidentDeclaredAt: -1, createdAt: -1 })
      .limit(5)
      .populate("createdBy", "name email")
      .populate("assignedTo", "name email"),
    Ticket.countDocuments({ ...filter, severity: "SEV-1", status: { $in: ["Open", "In Progress"] } }),
    Ticket.countDocuments({ ...filter, escalationLevel: { $gte: 1 }, status: { $in: ["Open", "In Progress"] } }),
    Ticket.find({ ...filter, status: { $in: ["Open", "In Progress"] } })
      .select("priority status createdAt updatedAt firstResponseAt resolvedAt closedAt approvalStatus sla"),
    getPolicyMap(),
  ]);
  const recentActivity = accessibleTicketIds.length
    ? await Activity.find({
        ticket: { $in: accessibleTicketIds },
        ...(req.user.role === "USER" ? { action: { $ne: "internal_note_added" } } : {}),
      })
        .sort({ createdAt: -1 })
        .limit(8)
        .populate("performedBy", "name role")
        .populate("ticket", "ticketNumber title")
    : [];
  let slaAtRisk = 0;
  let slaBreached = 0;
  for (const active of activeTickets) {
    const policy = policyMap.get(active.priority);
    const snap = attachSlaSnapshot(active, policy)?.slaSnapshot;
    if (snap?.overallStatus === "Breached") slaBreached += 1;
    else if (snap?.overallStatus === "At Risk") slaAtRisk += 1;
  }
  const byStatus = Object.fromEntries(grouped.map(({ _id, count }) => [_id, count]));
  return sendSuccess(res, {
    total,
    open: byStatus.Open || 0,
    inProgress: byStatus["In Progress"] || 0,
    resolved: byStatus.Resolved || 0,
    cancelled: byStatus.Cancelled || 0,
    sev1Active: sev1Count,
    escalatedActive: escalatedCount,
    slaAtRisk,
    slaBreached,
    majorIncidents: majorIncidents.map((m) => attachSlaSnapshot(m, policyMap)),
    recentActivity,
  });
}

async function getTicket(req, res) {
  const ticket = await loadAccessibleTicket(req.params.id, req.user);
  const policy = await getPolicyForPriority(ticket.priority);
  await evaluateSingleTicketRules(ticket, policy);
  const refreshed = await loadAccessibleTicket(req.params.id, req.user);
  const collaborationTicket = await Ticket.findById(req.params.id).select("+followers");
  return sendSuccess(res, {
    ticket: attachSlaSnapshot(refreshed, policy),
    followState: {
      isFollowing: collaborationTicket.followers.some((follower) => follower.toString() === userId(req.user)),
      followerCount: collaborationTicket.followers.length,
    },
  });
}

async function updateTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const beforeAudit = ticketAuditSnapshot(ticket);
  const isAdmin = req.user.role === "ADMIN";
  if (!isAdmin && ticket.createdBy.toString() !== userId(req.user)) {
    throw httpError("Ticket not found", 404);
  }
  if (!isAdmin && (req.body.severity !== undefined || req.body.isMajorIncident !== undefined || req.body.escalationLevel !== undefined)) {
    throw httpError("Only administrators can modify incident severity or escalation fields", 403);
  }
  if (!isAdmin && ticket.status !== "Open") {
    throw httpError("Only open tickets can be edited", 409);
  }

  const fields = ["title", "description", "category"];
  if (isAdmin) fields.push("priority", "severity", "impact", "urgency", "resolutionDetails");
  const previousPriority = ticket.priority;
  const previousSeverity = ticket.severity;
  const previousCategory = ticket.category;
  const previousResolution = ticket.resolutionDetails;
  const previousDetails = {
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
  };
  for (const field of fields) {
    if (req.body[field] !== undefined) ticket[field] = req.body[field];
  }
  if (
    Object.prototype.hasOwnProperty.call(req.body, "customFields") ||
    ticket.category !== previousCategory
  ) {
    ticket.customFields = await validateTicketCustomFields(
      ticket.category,
      req.body.customFields === undefined ? {} : req.body.customFields,
    );
  }
  if (isAdmin) {
    if (req.body.severity !== undefined && req.body.priority === undefined) {
      ticket.priority = priorityFromSeverity(req.body.severity);
    } else if (req.body.priority !== undefined && req.body.severity === undefined) {
      ticket.severity = severityFromPriority(req.body.priority);
    }
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "assetId")) {
    const asset = await resolveTicketAsset(req.body.assetId, req.user);
    ticket.asset = asset?._id || null;
  }
  await ticket.save();
  let eventActivityId = null;
  if (ticket.priority !== previousPriority) {
    await applyTicketSlaSync(ticket);
    const priorityActivity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "priority_changed",
      previousValue: previousPriority,
      newValue: ticket.priority,
    });
    eventActivityId = priorityActivity._id;
  }
  if (ticket.severity !== previousSeverity) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "severity_changed",
      previousValue: previousSeverity,
      newValue: ticket.severity,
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
    const detailsActivity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "updated",
      newValue: "Ticket details updated",
    });
    eventActivityId ||= detailsActivity._id;
  }
  if (eventActivityId) {
    await processTicketChangeEvents(
      ticket,
      { priority: previousPriority, status: ticket.status, category: previousCategory },
      `ticket-change:${eventActivityId}`,
    );
  }
  const afterAudit = ticketAuditSnapshot(ticket);
  if (JSON.stringify(beforeAudit) !== JSON.stringify(afterAudit)) {
    await recordAudit({
      actor: req.user,
      action: "ticket.updated",
      resourceType: "ticket",
      resourceId: ticket._id,
      before: beforeAudit,
      after: afterAudit,
    });
  }
  await ticket.populate("createdBy", "name email role");
  await ticket.populate("assignedTo", "name email role");
  await ticket.populate("asset", "assetTag name assetType category status");
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) });
}

async function cancelTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (req.user.role !== "ADMIN" && ticket.createdBy.toString() !== userId(req.user)) {
    throw httpError("Ticket not found", 404);
  }
  if (ticket.status !== "Open") throw httpError("Only open tickets can be cancelled", 409);
  const beforeAudit = ticketAuditSnapshot(ticket);
  ticket.status = "Cancelled";
  await applyTicketSlaSync(ticket);
  await recordAudit({
    actor: req.user,
    action: "ticket.cancelled",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  const activity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "status_changed",
    previousValue: "Open",
    newValue: "Cancelled",
  });
  await notifyTicketParticipants({
    ticket,
    type: "ticket_status_changed",
    title: `${ticket.ticketNumber} status changed`,
    message: `Status changed from Open to Cancelled.`,
    eventKey: `ticket-status:${activity._id}`,
    excludeUserId: req.user._id,
  });
  await processTicketChangeEvents(
    ticket,
    { priority: ticket.priority, status: "Open", category: ticket.category },
    `ticket-status:${activity._id}`,
  );
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) });
}

async function updateStatus(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const nextStatus = req.body.status;
  if (req.user.role === "AGENT") {
    const isAssigned = ticket.assignedTo?.toString() === userId(req.user);
    const isTeamMember =
      ticket.team &&
      Boolean(
        await Team.exists({
          _id: ticket.team,
          $or: [{ members: req.user._id }, { leader: req.user._id }],
        }),
      );
    if (!isAssigned && !isTeamMember) {
      throw httpError("Agents may only update status on their assigned or team tickets", 403);
    }
  } else if (req.user.role !== "ADMIN") {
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

  const beforeAudit = ticketAuditSnapshot(ticket);
  const previousStatus = ticket.status;
  const isReopenTransition =
    ["Resolved", "Closed"].includes(previousStatus) && ["Open", "In Progress"].includes(nextStatus);
  ticket.status = nextStatus;
  if (nextStatus === "Resolved" && !ticket.resolvedAt) {
    ticket.resolvedAt = new Date();
  } else if (nextStatus === "Closed" && !ticket.closedAt) {
    ticket.closedAt = new Date();
  } else if (nextStatus === "Open" || nextStatus === "In Progress") {
    ticket.resolvedAt = null;
    ticket.closedAt = null;
    if (isReopenTransition) {
      ticket.reopenedCount = (ticket.reopenedCount || 0) + 1;
      ticket.reopenedAt = new Date();
    }
  }
  if (req.body.resolutionDetails?.trim()) {
    ticket.resolutionDetails = req.body.resolutionDetails.trim();
  }
  await applyTicketSlaSync(ticket, {
    actor: req.user,
    recordFirstResponse: ["ADMIN", "AGENT"].includes(req.user.role) && nextStatus !== "Open",
    resume: isReopenTransition,
  });
  await recordAudit({
    actor: req.user,
    action: "ticket.status_changed",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  const activity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: nextStatus === "Resolved" ? "resolved" : isReopenTransition ? "reopened" : "status_changed",
    previousValue: previousStatus,
    newValue: nextStatus,
  });
  await notifyTicketParticipants({
    ticket,
    type: "ticket_status_changed",
    title: `${ticket.ticketNumber} status changed`,
    message: `Status changed from ${previousStatus} to ${nextStatus}.`,
    eventKey: `ticket-status:${activity._id}`,
    excludeUserId: req.user._id,
  });
  await processTicketChangeEvents(
    ticket,
    { priority: ticket.priority, status: previousStatus, category: ticket.category },
    `ticket-status:${activity._id}`,
  );
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) });
}

async function assignTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const hasAssignee = Object.prototype.hasOwnProperty.call(req.body, "assignedTo");
  const hasTeam = Object.prototype.hasOwnProperty.call(req.body, "team");

  const assignedTo = hasAssignee ? (req.body.assignedTo || null) : ticket.assignedTo;
  const teamId = hasTeam ? (req.body.team || null) : ticket.team;

  const previousAssignee = ticket.assignedTo ? await User.findById(ticket.assignedTo) : null;
  const previousTeam = ticket.team ? await Team.findById(ticket.team) : null;
  const beforeAudit = ticketAuditSnapshot(ticket);

  let assignee = null;
  if (hasAssignee && assignedTo) {
    assignee = await User.findById(assignedTo);
    if (!assignee) throw httpError("Assignee account not found", 404);
    if (!["ADMIN", "AGENT"].includes(assignee.role)) {
      throw httpError("Assignee must be a support agent or administrator", 422);
    }
  }

  let targetTeam = null;
  if (teamId) {
    targetTeam = await Team.findById(teamId);
    if (!targetTeam) throw httpError("Team not found", 404);
    if (hasTeam && !targetTeam.isActive) throw httpError("Tickets cannot be assigned to an inactive team", 422);
  }

  if (assignedTo && teamId) {
    const assigneeId = assignedTo.toString();
    const isTeamMember = targetTeam.members.some((memberId) => memberId.toString() === assigneeId);
    if (!isTeamMember) throw httpError("Assignee must belong to the selected team", 422);
  }

  const assigneeChanged = hasAssignee && (ticket.assignedTo?.toString() || "") !== (assignedTo?.toString() || "");
  const teamChanged = hasTeam && (ticket.team?.toString() || "") !== (teamId?.toString() || "");

  if (!assigneeChanged && !teamChanged) {
    await ticket.populate("assignedTo", "name email role");
    await ticket.populate("team", "name categories assignmentStrategy");
    const policy = await getPolicyForPriority(ticket.priority);
    return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) });
  }

  if (assigneeChanged) ticket.assignedTo = assignedTo;
  if (teamChanged) ticket.team = teamId;

  await applyTicketSlaSync(ticket, {
    actor: req.user,
    recordFirstResponse: Boolean(assigneeChanged && assignedTo),
  });
  await recordAudit({
    actor: req.user,
    action: "ticket.assignment_changed",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });

  if (teamChanged) {
    const teamActivity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "team_assigned",
      previousValue: previousTeam?.name || "Unassigned team",
      newValue: targetTeam?.name || "Unassigned team",
    });
    await notifyTicketTeams({
      teams: [previousTeam, targetTeam],
      type: previousTeam ? "ticket_reassigned" : "ticket_assigned",
      title: `${previousTeam ? "Team reassigned" : "Team assigned"}: ${ticket.ticketNumber}`,
      message: previousTeam
        ? `"${ticket.title}" moved from ${previousTeam.name} to ${targetTeam?.name || "the unassigned queue"}.`
        : `"${ticket.title}" was assigned to ${targetTeam.name}.`,
      eventKey: `ticket-team-assignment:${teamActivity._id}`,
      ticketId: ticket._id,
      excludeUserId: req.user._id,
      excludeUserIds: assigneeChanged ? [assignedTo, previousAssignee?._id] : [],
    });
  }

  if (assigneeChanged) {
    const activity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "assigned",
      previousValue: previousAssignee?.name || "Unassigned",
      newValue: assignee?.name || "Unassigned",
    });

    if (previousAssignee && previousAssignee._id.toString() !== req.user._id.toString()) {
      await notifyUsers({
        recipients: [previousAssignee._id],
        type: "ticket_reassigned",
        title: `Reassigned: ${ticket.ticketNumber}`,
        message: `"${ticket.title}" was reassigned${assignee ? ` to ${assignee.name}` : " and is now unassigned"}.`,
        eventKey: `ticket-reassigned:${activity._id}:previous`,
        ticketId: ticket._id,
      });
    }
    if (assignee && assignedTo.toString() !== req.user._id.toString()) {
      await notifyUsers({
        recipients: [assignedTo],
        type: previousAssignee ? "ticket_reassigned" : "ticket_assigned",
        title: `${previousAssignee ? "Reassigned" : "Assigned"}: ${ticket.ticketNumber}`,
        message: `${req.user.name} ${previousAssignee ? "reassigned" : "assigned"} "${ticket.title}" (${ticket.priority}) to you.`,
        eventKey: `ticket-assigned:${activity._id}:current`,
        ticketId: ticket._id,
      });
    }

    if (ticket.team && assignedTo) {
      await Team.findByIdAndUpdate(ticket.team, { $set: { lastAssignedMember: assignedTo } });
    }
  }

  await ticket.populate("assignedTo", "name email role");
  await ticket.populate("team", "name categories assignmentStrategy");
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) });
}

async function claimTicket(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (["Closed", "Cancelled"].includes(ticket.status)) {
    throw httpError("Closed or cancelled tickets cannot be claimed", 409);
  }
  if (ticket.assignedTo && ticket.assignedTo.toString() !== userId(req.user)) {
    throw httpError("Ticket is already assigned to another staff member", 409);
  }
  if (ticket.team) {
    const isTeamMember =
      Boolean(
        await Team.exists({
          _id: ticket.team,
          isActive: true,
          $or: [{ members: req.user._id }, { leader: req.user._id }],
        }),
      );
    if (!isTeamMember) {
      throw httpError("Only active team members can claim tickets routed to a team", 403);
    }
  } else if (req.user.role === "AGENT") {
    throw httpError("Agents can only claim unassigned tickets belonging to their team", 403);
  }
  if (!ticket.assignedTo) {
    const beforeAudit = ticketAuditSnapshot(ticket);
    ticket.assignedTo = req.user._id;
    await applyTicketSlaSync(ticket, { actor: req.user, recordFirstResponse: true });
    await recordAudit({
      actor: req.user,
      action: "ticket.claimed",
      resourceType: "ticket",
      resourceId: ticket._id,
      before: beforeAudit,
      after: ticketAuditSnapshot(ticket),
    });
    const activity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "assigned",
      previousValue: "Unassigned",
      newValue: req.user.name,
    });
    await notifyTicketParticipants({
      ticket,
      type: "ticket_assigned",
      title: `Assigned: ${ticket.ticketNumber}`,
      message: `${req.user.name} claimed "${ticket.title}" (${ticket.priority}).`,
      eventKey: `ticket-assigned:${activity._id}`,
      excludeUserId: req.user._id,
    });
  }
  await ticket.populate("assignedTo", "name email role");
  await ticket.populate("team", "name categories assignmentStrategy");
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) });
}

async function listComments(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const filter = { ticket: req.params.id };
  if (req.user.role === "USER") filter.visibility = { $ne: "internal" };
  const comments = await Comment.find(filter)
    .sort({ createdAt: 1, _id: 1 })
    .populate("author", "name role");
  return sendSuccess(res, { comments });
}

async function addComment(req, res) {
  const ticket = await loadAccessibleTicket(req.params.id, req.user);
  const visibility = req.body.visibility || "public";
  const isInternal = visibility === "internal";
  if (isInternal && !["AGENT", "ADMIN"].includes(req.user.role)) {
    throw httpError("Only support staff can add internal notes", 403);
  }
  if (["Closed", "Cancelled"].includes(ticket.status)) {
    throw httpError("Comments are disabled for closed or cancelled tickets", 409);
  }
  const team = ticket.team ? await Team.findById(ticket.team._id || ticket.team).select("members leader") : null;
  const eligibleIds = new Set(
    [
      ticket.createdBy?._id || ticket.createdBy,
      ticket.assignedTo?._id || ticket.assignedTo,
      ...(team?.members || []),
      team?.leader,
    ]
      .filter(Boolean)
      .map((id) => id.toString()),
  );
  const eligibleUsers = await User.find({
    _id: { $in: [...eligibleIds] },
    ...(isInternal ? { role: { $in: ["AGENT", "ADMIN"] } } : {}),
  }).select("_id email");
  const eligibleMentionIds = new Set(eligibleUsers.map((candidate) => candidate._id.toString()));
  const requestedMentionIds = (req.body.mentions || []).map((id) => id.toString());
  if (requestedMentionIds.some((id) => !eligibleMentionIds.has(id))) {
    throw httpError("Mentions must be ticket participants or members of its support team", 422);
  }
  const emailMentions = [...req.body.content.matchAll(/(?:^|\s)@([\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/g)]
    .map((match) => match[1].toLowerCase());
  const emailMentionUsers = eligibleUsers.filter((candidate) => emailMentions.includes(candidate.email.toLowerCase()));
  const mentionedIds = [...new Set([...requestedMentionIds, ...emailMentionUsers.map((user) => user._id.toString())])];
  const comment = await Comment.create({
    ticket: ticket._id,
    author: req.user._id,
    content: req.body.content,
    visibility,
    mentions: mentionedIds,
  });
  if (!isInternal && ["ADMIN", "AGENT"].includes(req.user.role) && !ticket.firstResponseAt) {
    const rawTicket = await Ticket.findById(ticket._id);
    if (rawTicket) {
      await applyTicketSlaSync(rawTicket, { actor: req.user, recordFirstResponse: true });
    }
  }
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: isInternal ? "internal_note_added" : "commented",
    newValue: isInternal ? "Internal note added" : "Added a comment",
  });
  const teamRecipients = [...(team?.members || []), team?.leader].filter(Boolean);
  const followerTicket = await Ticket.findById(ticket._id).select("+followers").lean();
  const followerIds = followerTicket?.followers || [];
  if (isInternal) {
    const staffRecipients = await User.find({
      _id: { $in: [...eligibleIds, ...followerIds] },
      role: { $in: ["AGENT", "ADMIN"] },
    }).distinct("_id");
    await notifyUsers({
      recipients: staffRecipients,
      type: "new_comment",
      title: `Internal note: ${ticket.ticketNumber}`,
      message: `Support added an internal note to "${ticket.title}".`,
      eventKey: `ticket-comment:${comment._id}`,
      ticketId: ticket._id,
      excludeUserId: req.user._id,
    });
  } else {
    const currentParticipants = new Set([...eligibleIds]);
    const adminFollowers = await User.find({
      _id: { $in: followerIds },
      role: "ADMIN",
    }).distinct("_id");
    await notifyTicketParticipants({
      ticket,
      type: "new_comment",
      title: `New comment: ${ticket.ticketNumber}`,
      message: `${req.user.name} commented on "${ticket.title}".`,
      eventKey: `ticket-comment:${comment._id}`,
      excludeUserId: req.user._id,
      additionalRecipients: [...teamRecipients, ...followerIds.filter((id) => currentParticipants.has(id.toString())), ...adminFollowers],
    });
  }
  if (mentionedIds.length) {
    await notifyUsers({
      recipients: mentionedIds,
      type: "mention",
      title: `You were mentioned: ${ticket.ticketNumber}`,
      message: `${req.user.name} mentioned you on "${ticket.title}".`,
      eventKey: `ticket-mention:${comment._id}`,
      ticketId: ticket._id,
      excludeUserId: req.user._id,
    });
  }
  await comment.populate("author", "name role");
  return sendSuccess(res, { comment }, 201);
}

async function listActivity(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const filter = { ticket: req.params.id };
  if (req.user.role === "USER") filter.action = { $ne: "internal_note_added" };
  const activity = await Activity.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .populate("performedBy", "name role");
  return sendSuccess(res, { activity });
}

async function getFollowState(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const ticket = await Ticket.findById(req.params.id).select("+followers");
  if (!ticket) throw httpError("Ticket not found", 404);
  return sendSuccess(res, {
    isFollowing: ticket.followers.some((follower) => follower.toString() === userId(req.user)),
    followerCount: ticket.followers.length,
  });
}

async function followTicket(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const ticket = await Ticket.findOneAndUpdate(
    { _id: req.params.id, followers: { $ne: req.user._id } },
    { $addToSet: { followers: req.user._id } },
    { returnDocument: "after" },
  ).select("+followers");
  if (ticket) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "followed",
      newValue: "Started following ticket",
    });
  }
  const current = ticket || (await Ticket.findById(req.params.id).select("+followers"));
  if (!current) throw httpError("Ticket not found", 404);
  return sendSuccess(res, {
    isFollowing: true,
    followerCount: current.followers.length,
  });
}

async function unfollowTicket(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const ticket = await Ticket.findOneAndUpdate(
    { _id: req.params.id, followers: req.user._id },
    { $pull: { followers: req.user._id } },
    { returnDocument: "after" },
  ).select("+followers");
  if (ticket) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "unfollowed",
      newValue: "Stopped following ticket",
    });
  }
  const current = ticket || (await Ticket.findById(req.params.id).select("+followers"));
  if (!current) throw httpError("Ticket not found", 404);
  return sendSuccess(res, {
    isFollowing: false,
    followerCount: current.followers.length,
  });
}

async function updateClassification(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);

  const beforeAudit = ticketAuditSnapshot(ticket);
  const previousSeverity = ticket.severity;
  const previousPriority = ticket.priority;

  if (req.body.impact !== undefined) ticket.impact = req.body.impact;
  if (req.body.urgency !== undefined) ticket.urgency = req.body.urgency;

  if (req.body.severity !== undefined) {
    ticket.severity = req.body.severity;
    ticket.priority = req.body.priority || priorityFromSeverity(req.body.severity);
  } else if (req.body.priority !== undefined) {
    ticket.priority = req.body.priority;
    ticket.severity = severityFromPriority(req.body.priority);
  } else if (req.body.impact !== undefined || req.body.urgency !== undefined) {
    ticket.priority = derivePriorityFromAssessment(ticket.impact, ticket.urgency);
    ticket.severity = severityFromPriority(ticket.priority);
  }

  await applyTicketSlaSync(ticket);
  await recordAudit({
    actor: req.user,
    action: "ticket.classification_changed",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  if (ticket.severity !== previousSeverity) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "severity_changed",
      previousValue: previousSeverity,
      newValue: ticket.severity,
    });
  }
  if (ticket.priority !== previousPriority) {
    const priorityActivity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "priority_changed",
      previousValue: previousPriority,
      newValue: ticket.priority,
    });
    await processTicketChangeEvents(
      ticket,
      { priority: previousPriority, status: ticket.status, category: ticket.category },
      `ticket-priority:${priorityActivity._id}`,
    );
  }
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

async function declareMajorIncident(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (["Closed", "Cancelled"].includes(ticket.status)) {
    throw httpError("Cannot alter major incident state on a closed or cancelled ticket", 409);
  }

  const declare = Boolean(req.body.isMajorIncident);
  const reason = req.body.reason?.trim() || "";
  if (ticket.isMajorIncident === declare) {
    const populated = await loadAccessibleTicket(ticket._id, req.user);
    return sendSuccess(res, { ticket: populated });
  }

  const previousSeverity = ticket.severity;
  const previousPriority = ticket.priority;
  const previousStatus = ticket.status;
  const beforeAudit = ticketAuditSnapshot(ticket);

  ticket.isMajorIncident = declare;
  if (declare) {
    ticket.majorIncidentDeclaredAt = new Date();
    ticket.majorIncidentDeclaredBy = req.user._id;
    ticket.severity = "SEV-1";
    ticket.priority = "Critical";
    if (ticket.status === "Open") ticket.status = "In Progress";
  } else {
    ticket.majorIncidentDeclaredAt = null;
    ticket.majorIncidentDeclaredBy = null;
  }

  await applyTicketSlaSync(ticket, { actor: req.user, recordFirstResponse: declare });
  await recordAudit({
    actor: req.user,
    action: declare ? "ticket.major_incident_declared" : "ticket.major_incident_cleared",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  const majorActivity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: declare ? "major_incident_declared" : "major_incident_cleared",
    previousValue: declare ? "Standard Incident" : "Major Incident",
    newValue: declare ? (reason || "Declared SEV-1 Major Incident") : (reason || "Major incident cleared"),
  });
  if (declare) {
    await notifyTicketParticipants({
      ticket,
      type: "major_incident_declared",
      title: `Major incident: ${ticket.ticketNumber}`,
      message: `A major incident was declared for "${ticket.title}".`,
      eventKey: `major-incident:${majorActivity._id}`,
      excludeUserId: req.user._id,
    });
  }
  if (ticket.severity !== previousSeverity) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "severity_changed",
      previousValue: previousSeverity,
      newValue: ticket.severity,
    });
  }
  if (ticket.priority !== previousPriority) {
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "priority_changed",
      previousValue: previousPriority,
      newValue: ticket.priority,
    });
  }
  if (ticket.status !== previousStatus) {
    const statusActivity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "status_changed",
      previousValue: previousStatus,
      newValue: ticket.status,
    });
    await notifyTicketParticipants({
      ticket,
      type: "ticket_status_changed",
      title: `${ticket.ticketNumber} status changed`,
      message: `Status changed from ${previousStatus} to ${ticket.status}.`,
      eventKey: `ticket-status:${statusActivity._id}`,
      excludeUserId: req.user._id,
    });
  }
  await processTicketChangeEvents(
    ticket,
    { priority: previousPriority, status: previousStatus, category: ticket.category },
    `major-incident:${majorActivity._id}`,
  );
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

async function escalateIncident(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (["Resolved", "Closed", "Cancelled"].includes(ticket.status)) {
    throw httpError("Only active incidents can be escalated", 409);
  }

  const nextLevel = Number(req.body.escalationLevel);
  const previousLevel = ticket.escalationLevel || 0;
  const previousStatus = ticket.status;
  const beforeAudit = ticketAuditSnapshot(ticket);
  ticket.escalationLevel = nextLevel;
  ticket.escalatedAt = new Date();
  ticket.escalationReason = req.body.reason.trim();
  if (ticket.status === "Open") ticket.status = "In Progress";

  await applyTicketSlaSync(ticket, { actor: req.user, recordFirstResponse: true });
  await recordAudit({
    actor: req.user,
    action: "ticket.escalated",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "escalated",
    previousValue: `L${previousLevel}`,
    newValue: `L${nextLevel} · ${ticket.escalationReason}`,
  });
  if (ticket.status !== previousStatus) {
    const statusActivity = await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "status_changed",
      previousValue: previousStatus,
      newValue: ticket.status,
    });
    await notifyTicketParticipants({
      ticket,
      type: "ticket_status_changed",
      title: `${ticket.ticketNumber} status changed`,
      message: `Status changed from ${previousStatus} to ${ticket.status}.`,
      eventKey: `ticket-status:${statusActivity._id}`,
      excludeUserId: req.user._id,
    });
    await processTicketChangeEvents(
      ticket,
      { priority: ticket.priority, status: previousStatus, category: ticket.category },
      `ticket-escalation:${statusActivity._id}`,
    );
  }
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

async function reopenIncident(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const isAdmin = req.user.role === "ADMIN";
  const isOwner = ticket.createdBy.toString() === userId(req.user);

  if (!isAdmin && !isOwner) {
    throw httpError("Ticket not found", 404);
  }
  if (!["Resolved", "Closed"].includes(ticket.status)) {
    throw httpError("Only resolved or closed incidents can be reopened", 409);
  }
  if (!isAdmin && ticket.status === "Closed") {
    throw httpError("Only administrators can reopen closed incidents", 403);
  }

  const previousStatus = ticket.status;
  const beforeAudit = ticketAuditSnapshot(ticket);
  ticket.status = "Open";
  ticket.resolvedAt = null;
  ticket.closedAt = null;
  ticket.reopenedCount = (ticket.reopenedCount || 0) + 1;
  ticket.reopenedAt = new Date();
  await applyTicketSlaSync(ticket, { resume: true });
  await recordAudit({
    actor: req.user,
    action: "ticket.reopened",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });

  const reopenActivity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "reopened",
    previousValue: previousStatus,
    newValue: `Open · ${req.body.reason.trim()}`,
  });
  await notifyTicketParticipants({
    ticket,
    type: "ticket_status_changed",
    title: `${ticket.ticketNumber} status changed`,
    message: `Status changed from ${previousStatus} to Open.`,
    eventKey: `ticket-status:${reopenActivity._id}`,
    excludeUserId: req.user._id,
  });
  await processTicketChangeEvents(
    ticket,
    { priority: ticket.priority, status: previousStatus, category: ticket.category },
    `ticket-reopened:${reopenActivity._id}`,
  );

  const populated = await loadAccessibleTicket(ticket._id, req.user);
  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

async function pauseTicketSla(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (!["Open", "In Progress"].includes(ticket.status)) {
    throw httpError("SLA can only be paused on active Open or In Progress tickets", 409);
  }
  if (ticket.sla?.isPaused) {
    throw httpError("SLA timer is already paused", 409);
  }
  const beforeAudit = ticketAuditSnapshot(ticket);
  const reason = req.body.reason.trim();
  await applyTicketSlaSync(ticket, { pauseReason: reason });
  await recordAudit({
    actor: req.user,
    action: "ticket.sla_paused",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "sla_paused",
    newValue: reason,
  });
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

async function resumeTicketSla(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  if (!["Open", "In Progress"].includes(ticket.status)) {
    throw httpError("SLA can only be resumed on active tickets", 409);
  }
  if (!ticket.sla?.isPaused) {
    throw httpError("SLA timer is not currently paused", 409);
  }
  if (ticket.approvalStatus === "Pending Approval") {
    throw httpError("Service request SLA remains paused while approval is pending", 409);
  }
  const beforeAudit = ticketAuditSnapshot(ticket);
  const previousReason = ticket.sla.pauseReason || "Paused";
  await applyTicketSlaSync(ticket, { resume: true });
  await recordAudit({
    actor: req.user,
    action: "ticket.sla_resumed",
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: ticketAuditSnapshot(ticket),
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "sla_resumed",
    previousValue: previousReason,
    newValue: "Running",
  });
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

async function linkRelatedIncident(req, res) {
  const { relatedTicketId } = req.body;
  if (req.params.id === relatedTicketId) {
    throw httpError("An incident cannot be linked to itself", 422);
  }
  const [ticket, related] = await Promise.all([
    Ticket.findById(req.params.id),
    Ticket.findById(relatedTicketId),
  ]);
  if (!ticket || !related) throw httpError("Incident not found", 404);

  const alreadyLinked = ticket.relatedIncidents.some((entry) => entry.toString() === relatedTicketId);
  if (!alreadyLinked) {
    const beforeTicket = ticketAuditSnapshot(ticket);
    const beforeRelated = ticketAuditSnapshot(related);
    await Promise.all([
      Ticket.findByIdAndUpdate(ticket._id, { $addToSet: { relatedIncidents: related._id } }),
      Ticket.findByIdAndUpdate(related._id, { $addToSet: { relatedIncidents: ticket._id } }),
    ]);
    await Promise.all([
      recordActivity({
        ticket: ticket._id,
        performedBy: req.user._id,
        action: "related_linked",
        newValue: `${related.ticketNumber} (${related.severity})`,
      }),
      recordActivity({
        ticket: related._id,
        performedBy: req.user._id,
        action: "related_linked",
        newValue: `${ticket.ticketNumber} (${ticket.severity})`,
      }),
    ]);
    await Promise.all([
      recordAudit({
        actor: req.user,
        action: "ticket.related_incident_linked",
        resourceType: "ticket",
        resourceId: ticket._id,
        before: beforeTicket,
        after: { ...beforeTicket, relatedIncidents: [...(ticket.relatedIncidents || []).map((id) => id.toString()), related._id.toString()] },
      }),
      recordAudit({
        actor: req.user,
        action: "ticket.related_incident_linked",
        resourceType: "ticket",
        resourceId: related._id,
        before: beforeRelated,
        after: { ...beforeRelated, relatedIncidents: [...(related.relatedIncidents || []).map((id) => id.toString()), ticket._id.toString()] },
      }),
    ]);
  }
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  return sendSuccess(res, { ticket: populated });
}

async function unlinkRelatedIncident(req, res) {
  const { relatedId } = req.params;
  const [ticket, related] = await Promise.all([
    Ticket.findById(req.params.id),
    Ticket.findById(relatedId),
  ]);
  if (!ticket) throw httpError("Incident not found", 404);
  const beforeTicket = ticketAuditSnapshot(ticket);
  const beforeRelated = related ? ticketAuditSnapshot(related) : null;

  await Promise.all([
    Ticket.findByIdAndUpdate(ticket._id, { $pull: { relatedIncidents: relatedId } }),
    related ? Ticket.findByIdAndUpdate(related._id, { $pull: { relatedIncidents: ticket._id } }) : Promise.resolve(),
  ]);
  if (related) {
    await Promise.all([
      recordAudit({
        actor: req.user,
        action: "ticket.related_incident_unlinked",
        resourceType: "ticket",
        resourceId: ticket._id,
        before: beforeTicket,
        after: {
          ...beforeTicket,
          relatedIncidents: (ticket.relatedIncidents || [])
            .filter((id) => id.toString() !== relatedId)
            .map((id) => id.toString()),
        },
      }),
      recordAudit({
        actor: req.user,
        action: "ticket.related_incident_unlinked",
        resourceType: "ticket",
        resourceId: related._id,
        before: beforeRelated,
        after: {
          ...beforeRelated,
          relatedIncidents: (related.relatedIncidents || [])
            .filter((id) => id.toString() !== ticket._id.toString())
            .map((id) => id.toString()),
        },
      }),
    ]);
    await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "related_unlinked",
      previousValue: related.ticketNumber,
      newValue: "Unlinked related incident",
    });
  }
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  return sendSuccess(res, { ticket: populated });
}

async function linkKnowledgeArticle(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const article = await KnowledgeArticle.findOne({
    _id: req.body.articleId,
    status: "Published",
  }).select("_id title");
  if (!article) throw httpError("Choose a published knowledge article", 422);
  if (ticket.knowledgeArticles.some((articleId) => articleId.toString() === article._id.toString())) {
    throw httpError("This knowledge article is already linked to the ticket", 409);
  }

  const before = ticketAuditSnapshot(ticket);
  ticket.knowledgeArticles.push(article._id);
  await ticket.save();
  await recordAudit({
    actor: req.user,
    action: "ticket.knowledge_article_linked",
    resourceType: "ticket",
    resourceId: ticket._id,
    before,
    after: ticketAuditSnapshot(ticket),
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "knowledge_article_linked",
    newValue: article.title,
  });
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  return sendSuccess(res, { ticket: populated }, 201);
}

async function unlinkKnowledgeArticle(req, res) {
  await loadAccessibleTicket(req.params.id, req.user);
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Ticket not found", 404);
  const articleId = req.params.articleId;
  const index = ticket.knowledgeArticles.findIndex((id) => id.toString() === articleId);
  if (index < 0) throw httpError("Knowledge article is not linked to this ticket", 404);

  const before = ticketAuditSnapshot(ticket);
  ticket.knowledgeArticles.splice(index, 1);
  await ticket.save();
  await recordAudit({
    actor: req.user,
    action: "ticket.knowledge_article_unlinked",
    resourceType: "ticket",
    resourceId: ticket._id,
    before,
    after: ticketAuditSnapshot(ticket),
  });
  await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "knowledge_article_unlinked",
    newValue: articleId,
  });
  const populated = await loadAccessibleTicket(ticket._id, req.user);
  return sendSuccess(res, { ticket: populated });
}

module.exports = {
  loadAccessibleTicket,
  createTicket,
  listTickets,
  ticketSummary,
  getTicket,
  updateTicket,
  cancelTicket,
  updateStatus,
  assignTicket,
  claimTicket,
  listComments,
  addComment,
  listActivity,
  getFollowState,
  followTicket,
  unfollowTicket,
  updateClassification,
  declareMajorIncident,
  escalateIncident,
  reopenIncident,
  pauseTicketSla,
  resumeTicketSla,
  linkRelatedIncident,
  unlinkRelatedIncident,
  linkKnowledgeArticle,
  unlinkKnowledgeArticle,
};
