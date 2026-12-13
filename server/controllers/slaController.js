const { SLAPolicy, isValidTimeZone } = require("../models/SLAPolicy");
const { SLABreach } = require("../models/SLABreach");
const { Ticket, priorities } = require("../models/Ticket");
const User = require("../models/User");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");
const {
  ensureDefaultPolicies,
  getPolicyMap,
  computeTicketSlaSnapshot,
  resyncTicketsForPriority,
  evaluateActiveTicketSlas,
} = require("../services/slaService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDateRangeFilter(createdFrom, createdTo) {
  if (!createdFrom && !createdTo) return {};
  const range = {};
  if (createdFrom) range.$gte = new Date(createdFrom);
  if (createdTo) {
    const end = new Date(createdTo);
    if (/^\d{4}-\d{2}-\d{2}$/.test(createdTo)) end.setUTCHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return { createdAt: range };
}

async function listPolicies(_req, res) {
  await ensureDefaultPolicies();
  const policies = await SLAPolicy.find()
    .populate("escalationRules.autoAssignAdmin", "name email role")
    .populate("updatedBy", "name email");

  const order = ["Critical", "High", "Medium", "Low"];
  policies.sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority));
  return sendSuccess(res, { policies });
}

async function updatePolicy(req, res) {
  await ensureDefaultPolicies();
  const { priority } = req.params;
  if (!priorities.includes(priority)) {
    throw httpError("Invalid SLA policy priority", 422);
  }

  const policy = await SLAPolicy.findOne({ priority });
  if (!policy) throw httpError("SLA policy not found", 404);
  const before = policyAuditSnapshot(policy);

  if (req.body.name !== undefined) policy.name = req.body.name.trim();
  if (req.body.description !== undefined) policy.description = req.body.description.trim();
  if (req.body.firstResponseMinutes !== undefined) {
    policy.firstResponseMinutes = Number(req.body.firstResponseMinutes);
  }
  if (req.body.resolutionMinutes !== undefined) {
    policy.resolutionMinutes = Number(req.body.resolutionMinutes);
  }
  if (req.body.warningThresholdPercent !== undefined) {
    policy.warningThresholdPercent = Number(req.body.warningThresholdPercent);
  }
  if (req.body.isActive !== undefined) {
    policy.isActive = Boolean(req.body.isActive);
  }

  if (req.body.businessHours && typeof req.body.businessHours === "object") {
    const bh = req.body.businessHours;
    if (bh.enabled !== undefined) policy.businessHours.enabled = Boolean(bh.enabled);
    if (bh.timezone !== undefined) {
      if (!isValidTimeZone(bh.timezone)) {
        throw httpError("Provide a valid IANA time zone (e.g. UTC, America/New_York, Asia/Kolkata)", 422);
      }
      policy.businessHours.timezone = bh.timezone;
    }
    if (Array.isArray(bh.workingDays)) {
      policy.businessHours.workingDays = Array.from(new Set(bh.workingDays.map(Number))).sort((a, b) => a - b);
    }
    if (bh.startHour !== undefined) policy.businessHours.startHour = Number(bh.startHour);
    if (bh.startMinute !== undefined) policy.businessHours.startMinute = Number(bh.startMinute);
    if (bh.endHour !== undefined) policy.businessHours.endHour = Number(bh.endHour);
    if (bh.endMinute !== undefined) policy.businessHours.endMinute = Number(bh.endMinute);
  }

  if (req.body.escalationRules && typeof req.body.escalationRules === "object") {
    const er = req.body.escalationRules;
    if (er.escalateOnWarning !== undefined) policy.escalationRules.escalateOnWarning = Boolean(er.escalateOnWarning);
    if (er.escalateOnBreach !== undefined) policy.escalationRules.escalateOnBreach = Boolean(er.escalateOnBreach);
    if (er.warningEscalationLevel !== undefined) {
      policy.escalationRules.warningEscalationLevel = Number(er.warningEscalationLevel);
    }
    if (er.breachEscalationLevel !== undefined) {
      policy.escalationRules.breachEscalationLevel = Number(er.breachEscalationLevel);
    }
    if (er.notifyAdmins !== undefined) policy.escalationRules.notifyAdmins = Boolean(er.notifyAdmins);
    if (er.notifyAssignee !== undefined) policy.escalationRules.notifyAssignee = Boolean(er.notifyAssignee);
    if (Object.prototype.hasOwnProperty.call(er, "autoAssignAdmin")) {
      if (er.autoAssignAdmin) {
        const assignee = await User.findById(er.autoAssignAdmin);
        if (!assignee || assignee.role !== "ADMIN") {
          throw httpError("Auto-escalation assignee must be an administrator", 422);
        }
        policy.escalationRules.autoAssignAdmin = assignee._id;
      } else {
        policy.escalationRules.autoAssignAdmin = null;
      }
    }
  }

  policy.updatedBy = req.user._id;
  await policy.save();
  await recordAudit({
    actor: req.user,
    action: "sla_policy.updated",
    resourceType: "sla_policy",
    resourceId: policy._id,
    before,
    after: policyAuditSnapshot(policy),
  });
  const syncedTickets = await resyncTicketsForPriority(priority);
  await policy.populate("escalationRules.autoAssignAdmin", "name email role");
  await policy.populate("updatedBy", "name email");

  return sendSuccess(res, { policy, syncedTickets });
}

function policyAuditSnapshot(policy) {
  const value = policy.toObject({ depopulate: true });
  return {
    priority: value.priority,
    name: value.name,
    description: value.description,
    firstResponseMinutes: value.firstResponseMinutes,
    resolutionMinutes: value.resolutionMinutes,
    warningThresholdPercent: value.warningThresholdPercent,
    businessHours: value.businessHours,
    escalationRules: value.escalationRules,
    isActive: value.isActive,
  };
}

async function slaReport(req, res) {
  const { createdFrom = "", createdTo = "", priority = "" } = req.query;
  const filter = { ...buildDateRangeFilter(createdFrom, createdTo) };
  if (priority && priorities.includes(priority)) {
    filter.priority = priority;
  }

  const now = new Date();
  const [policyMap, tickets, totalBreaches, unacknowledgedBreaches] = await Promise.all([
    getPolicyMap(),
    Ticket.find(filter)
      .select("ticketNumber title priority severity status createdAt updatedAt firstResponseAt resolvedAt closedAt approvalStatus assignedTo sla")
      .populate("assignedTo", "name email"),
    SLABreach.countDocuments(priority ? { priority } : {}),
    SLABreach.countDocuments({ acknowledged: false, ...(priority ? { priority } : {}) }),
  ]);

  let responseMetCount = 0;
  let responseBreachedCount = 0;
  let resolutionMetCount = 0;
  let resolutionBreachedCount = 0;
  let activeAtRiskCount = 0;
  let activeBreachedCount = 0;
  let activePausedCount = 0;
  let responseTimeSumMs = 0;
  let responseTimeSamples = 0;
  let resolutionTimeSumMs = 0;
  let resolutionTimeSamples = 0;

  const byPriorityMap = new Map(
    ["Critical", "High", "Medium", "Low"].map((p) => [
      p,
      {
        priority: p,
        total: 0,
        responseMet: 0,
        responseBreached: 0,
        resolutionMet: 0,
        resolutionBreached: 0,
        atRisk: 0,
        complianceRate: null,
      },
    ]),
  );

  const atRiskTickets = [];
  const breachedTickets = [];

  for (const ticket of tickets) {
    const policy = policyMap.get(ticket.priority);
    const snapshot = computeTicketSlaSnapshot(ticket, policy, now);
    const bucket = byPriorityMap.get(ticket.priority);
    bucket.total += 1;

    if (snapshot.response.status === "Met") {
      responseMetCount += 1;
      bucket.responseMet += 1;
    } else if (snapshot.response.status === "Breached") {
      responseBreachedCount += 1;
      bucket.responseBreached += 1;
    }
    if (ticket.firstResponseAt) {
      responseTimeSumMs += snapshot.response.elapsedMs;
      responseTimeSamples += 1;
    }

    if (snapshot.resolution.status === "Met") {
      resolutionMetCount += 1;
      bucket.resolutionMet += 1;
    } else if (snapshot.resolution.status === "Breached") {
      resolutionBreachedCount += 1;
      bucket.resolutionBreached += 1;
    }
    if (ticket.resolvedAt) {
      resolutionTimeSumMs += snapshot.resolution.elapsedMs;
      resolutionTimeSamples += 1;
    }

    const isActive = ["Open", "In Progress"].includes(ticket.status);
    if (isActive && snapshot.isPaused) {
      activePausedCount += 1;
    }
    if (isActive && snapshot.overallStatus === "At Risk") {
      activeAtRiskCount += 1;
      bucket.atRisk += 1;
      if (atRiskTickets.length < 8) {
        atRiskTickets.push({
          _id: ticket._id,
          ticketNumber: ticket.ticketNumber,
          title: ticket.title,
          priority: ticket.priority,
          status: ticket.status,
          assignedTo: ticket.assignedTo,
          slaSnapshot: snapshot,
        });
      }
    }
    if (isActive && snapshot.overallStatus === "Breached") {
      activeBreachedCount += 1;
      if (breachedTickets.length < 8) {
        breachedTickets.push({
          _id: ticket._id,
          ticketNumber: ticket.ticketNumber,
          title: ticket.title,
          priority: ticket.priority,
          status: ticket.status,
          assignedTo: ticket.assignedTo,
          slaSnapshot: snapshot,
        });
      }
    }
  }

  const responseMeasured = responseMetCount + responseBreachedCount;
  const resolutionMeasured = resolutionMetCount + resolutionBreachedCount;
  const totalMeasured = responseMeasured + resolutionMeasured;
  const totalMet = responseMetCount + resolutionMetCount;

  const byPriority = Array.from(byPriorityMap.values()).map((entry) => {
    const measured = entry.responseMet + entry.responseBreached + entry.resolutionMet + entry.resolutionBreached;
    const met = entry.responseMet + entry.resolutionMet;
    return {
      ...entry,
      complianceRate: measured > 0 ? Number(((met / measured) * 100).toFixed(1)) : null,
    };
  });

  return sendSuccess(res, {
    summary: {
      totalTickets: tickets.length,
      overallComplianceRate: totalMeasured > 0 ? Number(((totalMet / totalMeasured) * 100).toFixed(1)) : null,
      firstResponseComplianceRate:
        responseMeasured > 0 ? Number(((responseMetCount / responseMeasured) * 100).toFixed(1)) : null,
      resolutionComplianceRate:
        resolutionMeasured > 0 ? Number(((resolutionMetCount / resolutionMeasured) * 100).toFixed(1)) : null,
      responseMetCount,
      responseBreachedCount,
      resolutionMetCount,
      resolutionBreachedCount,
      activeAtRiskCount,
      activeBreachedCount,
      activePausedCount,
      totalBreaches,
      unacknowledgedBreaches,
      avgFirstResponseMinutes:
        responseTimeSamples > 0 ? Math.round(responseTimeSumMs / responseTimeSamples / 60000) : null,
      avgResolutionMinutes:
        resolutionTimeSamples > 0 ? Math.round(resolutionTimeSumMs / resolutionTimeSamples / 60000) : null,
    },
    byPriority,
    atRiskTickets,
    breachedTickets,
    evaluatedAt: now.toISOString(),
  });
}

async function listBreaches(req, res) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
  const filter = {};
  if (req.query.priority && priorities.includes(req.query.priority)) filter.priority = req.query.priority;
  if (req.query.breachType && ["First Response", "Resolution"].includes(req.query.breachType)) {
    filter.breachType = req.query.breachType;
  }
  if (req.query.acknowledged === "true" || req.query.acknowledged === "false") {
    filter.acknowledged = req.query.acknowledged === "true";
  }
  if (req.query.search?.trim()) {
    const regex = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ ticketNumber: regex }, { ticketTitle: regex }];
  }

  const [breaches, total] = await Promise.all([
    SLABreach.find(filter)
      .sort({ breachedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("assignedTo", "name email")
      .populate("acknowledgedBy", "name email"),
    SLABreach.countDocuments(filter),
  ]);

  return sendSuccess(res, { breaches }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function acknowledgeBreach(req, res) {
  const breach = await SLABreach.findById(req.params.breachId);
  if (!breach) throw httpError("SLA breach record not found", 404);
  breach.acknowledged = true;
  breach.acknowledgedBy = req.user._id;
  breach.acknowledgedAt = new Date();
  await breach.save();
  await breach.populate("assignedTo", "name email");
  await breach.populate("acknowledgedBy", "name email");
  return sendSuccess(res, { breach });
}

async function triggerEvaluation(req, res) {
  const simulatedNow = req.body?.now ? new Date(req.body.now) : new Date();
  if (Number.isNaN(simulatedNow.getTime())) {
    throw httpError("Invalid evaluation timestamp", 422);
  }
  const result = await evaluateActiveTicketSlas(simulatedNow);
  return sendSuccess(res, result);
}

module.exports = {
  listPolicies,
  updatePolicy,
  slaReport,
  listBreaches,
  acknowledgeBreach,
  triggerEvaluation,
};
