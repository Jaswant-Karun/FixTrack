const { SLAPolicy, isValidTimeZone } = require("../models/SLAPolicy");
const { SLABreach } = require("../models/SLABreach");
const { Ticket } = require("../models/Ticket");
const User = require("../models/User");
const { recordActivity } = require("../utils/responses");
const { notifyUsers, notifyTicketParticipants } = require("./notificationService");
const {
  processAutomationEvent,
  processTicketChangeEvents,
} = require("./automationService");

const MINUTE_MS = 60 * 1000;
const MAX_CALENDAR_DAYS = 3650;
const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formatterCache = new Map();

const DEFAULT_SLA_POLICIES = [
  {
    priority: "Critical",
    name: "Critical 24/7 SLA",
    description: "Immediate 24/7 response and expedited resolution for business-critical outages.",
    firstResponseMinutes: 15,
    resolutionMinutes: 240,
    warningThresholdPercent: 75,
    businessHours: {
      enabled: false,
      timezone: "UTC",
      workingDays: [1, 2, 3, 4, 5],
      startHour: 9,
      startMinute: 0,
      endHour: 17,
      endMinute: 0,
    },
    escalationRules: {
      escalateOnWarning: true,
      escalateOnBreach: true,
      warningEscalationLevel: 1,
      breachEscalationLevel: 2,
      notifyAdmins: true,
      notifyAssignee: true,
    },
    isActive: true,
  },
  {
    priority: "High",
    name: "High Priority Business SLA",
    description: "Accelerated response and same-day business-hours resolution for high-impact issues.",
    firstResponseMinutes: 60,
    resolutionMinutes: 480,
    warningThresholdPercent: 75,
    businessHours: {
      enabled: true,
      timezone: "UTC",
      workingDays: [1, 2, 3, 4, 5],
      startHour: 9,
      startMinute: 0,
      endHour: 17,
      endMinute: 0,
    },
    escalationRules: {
      escalateOnWarning: false,
      escalateOnBreach: true,
      warningEscalationLevel: 1,
      breachEscalationLevel: 2,
      notifyAdmins: true,
      notifyAssignee: true,
    },
    isActive: true,
  },
  {
    priority: "Medium",
    name: "Standard Business SLA",
    description: "Standard support commitment measured across business operating hours.",
    firstResponseMinutes: 240,
    resolutionMinutes: 1440,
    warningThresholdPercent: 75,
    businessHours: {
      enabled: true,
      timezone: "UTC",
      workingDays: [1, 2, 3, 4, 5],
      startHour: 9,
      startMinute: 0,
      endHour: 17,
      endMinute: 0,
    },
    escalationRules: {
      escalateOnWarning: false,
      escalateOnBreach: true,
      warningEscalationLevel: 1,
      breachEscalationLevel: 1,
      notifyAdmins: true,
      notifyAssignee: true,
    },
    isActive: true,
  },
  {
    priority: "Low",
    name: "Low Priority SLA",
    description: "Planned resolution targets for routine inquiries and non-urgent requests.",
    firstResponseMinutes: 480,
    resolutionMinutes: 2880,
    warningThresholdPercent: 80,
    businessHours: {
      enabled: true,
      timezone: "UTC",
      workingDays: [1, 2, 3, 4, 5],
      startHour: 9,
      startMinute: 0,
      endHour: 17,
      endMinute: 0,
    },
    escalationRules: {
      escalateOnWarning: false,
      escalateOnBreach: true,
      warningEscalationLevel: 1,
      breachEscalationLevel: 1,
      notifyAdmins: true,
      notifyAssignee: true,
    },
    isActive: true,
  },
];

let policiesSeededOnce = false;

function resetSlaSeedFlag() {
  policiesSeededOnce = false;
}

async function ensureDefaultPolicies() {
  if (!policiesSeededOnce) {
    const count = await SLAPolicy.countDocuments();
    if (count < DEFAULT_SLA_POLICIES.length) {
      await SLAPolicy.bulkWrite(
        DEFAULT_SLA_POLICIES.map((policy) => ({
          updateOne: {
            filter: { priority: policy.priority },
            update: { $setOnInsert: policy },
            upsert: true,
          },
        })),
      );
    }
    policiesSeededOnce = true;
  }
}

async function getPolicyMap() {
  await ensureDefaultPolicies();
  const policies = await SLAPolicy.find().populate("escalationRules.autoAssignAdmin", "name email role");
  return new Map(policies.map((p) => [p.priority, p]));
}

async function getPolicyForPriority(priority = "Medium") {
  await ensureDefaultPolicies();
  const policy = await SLAPolicy.findOne({ priority }).populate("escalationRules.autoAssignAdmin", "name email role");
  if (policy) return policy;
  const fallback = DEFAULT_SLA_POLICIES.find((p) => p.priority === priority) || DEFAULT_SLA_POLICIES[2];
  return fallback;
}

function getFormatter(timeZone) {
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  if (!formatterCache.has(tz)) {
    formatterCache.set(
      tz,
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        weekday: "short",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );
  }
  return formatterCache.get(tz);
}

function getZonedParts(date, timeZone = "UTC") {
  const parts = getFormatter(timeZone).formatToParts(date);
  const values = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  const hour = Number(values.hour) === 24 ? 0 : Number(values.hour);
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    weekday: WEEKDAY_MAP[values.weekday] ?? 0,
    hour,
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function zonedWallClockToUtc(year, month, day, hour, minute, timeZone = "UTC") {
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstParts = getZonedParts(new Date(desired), timeZone);
  const firstActual = Date.UTC(
    firstParts.year,
    firstParts.month - 1,
    firstParts.day,
    firstParts.hour,
    firstParts.minute,
    firstParts.second,
    0,
  );
  let candidate = desired - (firstActual - desired);
  const secondParts = getZonedParts(new Date(candidate), timeZone);
  const secondActual = Date.UTC(
    secondParts.year,
    secondParts.month - 1,
    secondParts.day,
    secondParts.hour,
    secondParts.minute,
    0,
    0,
  );
  const adjust = desired - secondActual;
  if (adjust !== 0) {
    candidate += adjust;
  }
  return new Date(candidate);
}

function getWorkWindowForLocalDate(year, month, day, businessHours) {
  const tz = businessHours?.timezone || "UTC";
  const workingDays = Array.isArray(businessHours?.workingDays) ? businessHours.workingDays : [1, 2, 3, 4, 5];
  const midday = zonedWallClockToUtc(year, month, day, 12, 0, tz);
  const { weekday } = getZonedParts(midday, tz);
  if (!workingDays.includes(weekday)) return null;

  const startMs = zonedWallClockToUtc(
    year,
    month,
    day,
    Number(businessHours.startHour ?? 9),
    Number(businessHours.startMinute ?? 0),
    tz,
  ).getTime();
  const endMs = zonedWallClockToUtc(
    year,
    month,
    day,
    Number(businessHours.endHour ?? 17),
    Number(businessHours.endMinute ?? 0),
    tz,
  ).getTime();

  if (endMs <= startMs) return null;
  return [startMs, endMs];
}

function normalizePauseIntervals(pauseHistory = [], openEndMs) {
  if (!Array.isArray(pauseHistory) || !pauseHistory.length) return [];
  const raw = [];
  for (const item of pauseHistory) {
    if (!item?.pausedAt) continue;
    const start = new Date(item.pausedAt).getTime();
    const end = item.resumedAt ? new Date(item.resumedAt).getTime() : openEndMs;
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      raw.push([start, end]);
    }
  }
  if (!raw.length) return [];
  raw.sort((a, b) => a[0] - b[0]);
  const merged = [raw[0]];
  for (let i = 1; i < raw.length; i += 1) {
    const prev = merged[merged.length - 1];
    if (raw[i][0] <= prev[1]) {
      prev[1] = Math.max(prev[1], raw[i][1]);
    } else {
      merged.push(raw[i]);
    }
  }
  return merged;
}

function subtractIntervals(rangeStart, rangeEnd, mergedPauses) {
  if (rangeEnd <= rangeStart) return [];
  if (!mergedPauses.length) return [[rangeStart, rangeEnd]];
  const pieces = [];
  let cursor = rangeStart;
  for (const [pStart, pEnd] of mergedPauses) {
    if (pEnd <= cursor) continue;
    if (pStart >= rangeEnd) break;
    if (pStart > cursor) {
      pieces.push([cursor, Math.min(pStart, rangeEnd)]);
    }
    cursor = Math.max(cursor, pEnd);
    if (cursor >= rangeEnd) break;
  }
  if (cursor < rangeEnd) {
    pieces.push([cursor, rangeEnd]);
  }
  return pieces;
}

function calculateActiveElapsedMs(startDate, endDate, businessHours = null, pauseHistory = []) {
  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;

  const pauses = normalizePauseIntervals(pauseHistory, endMs);

  if (!businessHours?.enabled) {
    const pieces = subtractIntervals(startMs, endMs, pauses);
    return pieces.reduce((sum, [a, b]) => sum + (b - a), 0);
  }

  const tz = businessHours.timezone || "UTC";
  const startParts = getZonedParts(new Date(startMs), tz);
  const endParts = getZonedParts(new Date(endMs), tz);
  const endKey = endParts.year * 10000 + endParts.month * 100 + endParts.day;

  let y = startParts.year;
  let m = startParts.month;
  let d = startParts.day;
  let total = 0;

  for (let guard = 0; guard < MAX_CALENDAR_DAYS; guard += 1) {
    const dayKey = y * 10000 + m * 100 + d;
    if (dayKey > endKey) break;
    const win = getWorkWindowForLocalDate(y, m, d, businessHours);
    if (win) {
      const cStart = Math.max(win[0], startMs);
      const cEnd = Math.min(win[1], endMs);
      if (cEnd > cStart) {
        const pieces = subtractIntervals(cStart, cEnd, pauses);
        for (const [a, b] of pieces) total += b - a;
      }
    }
    const nextDay = new Date(Date.UTC(y, m - 1, d + 1));
    y = nextDay.getUTCFullYear();
    m = nextDay.getUTCMonth() + 1;
    d = nextDay.getUTCDate();
  }

  return total;
}

function calculateDueDate(startDate, targetMinutes, businessHours = null, pauseHistory = []) {
  const startMs = new Date(startDate).getTime();
  const targetMs = Number(targetMinutes) * MINUTE_MS;
  if (!Number.isFinite(startMs) || !Number.isFinite(targetMs) || targetMs <= 0) return null;

  const hasOpenPause = Array.isArray(pauseHistory) && pauseHistory.some((item) => item?.pausedAt && !item?.resumedAt);
  if (hasOpenPause) return null;

  const pauses = normalizePauseIntervals(pauseHistory, startMs);

  if (!businessHours?.enabled) {
    let cursor = startMs;
    let remaining = targetMs;
    for (const [pStart, pEnd] of pauses) {
      if (pEnd <= cursor) continue;
      if (pStart > cursor) {
        const available = pStart - cursor;
        if (remaining <= available) return new Date(cursor + remaining);
        remaining -= available;
      }
      cursor = Math.max(cursor, pEnd);
    }
    return new Date(cursor + remaining);
  }

  const tz = businessHours.timezone || "UTC";
  const startParts = getZonedParts(new Date(startMs), tz);
  let y = startParts.year;
  let m = startParts.month;
  let d = startParts.day;
  let remaining = targetMs;

  for (let guard = 0; guard < MAX_CALENDAR_DAYS; guard += 1) {
    const win = getWorkWindowForLocalDate(y, m, d, businessHours);
    if (win && win[1] > startMs) {
      const cStart = Math.max(win[0], startMs);
      const cEnd = win[1];
      if (cEnd > cStart) {
        const pieces = subtractIntervals(cStart, cEnd, pauses);
        for (const [a, b] of pieces) {
          const available = b - a;
          if (remaining <= available) return new Date(a + remaining);
          remaining -= available;
        }
      }
    }
    const nextDay = new Date(Date.UTC(y, m - 1, d + 1));
    y = nextDay.getUTCFullYear();
    m = nextDay.getUTCMonth() + 1;
    d = nextDay.getUTCDate();
  }

  return null;
}

function resolveEffectivePolicy(ticket, policy) {
  if (policy) return policy;
  const fallback = DEFAULT_SLA_POLICIES.find((p) => p.priority === (ticket?.priority || "Medium")) || DEFAULT_SLA_POLICIES[2];
  return {
    ...fallback,
    firstResponseMinutes: ticket?.sla?.firstResponseMinutes || fallback.firstResponseMinutes,
    resolutionMinutes: ticket?.sla?.resolutionMinutes || fallback.resolutionMinutes,
    warningThresholdPercent: ticket?.sla?.warningThresholdPercent || fallback.warningThresholdPercent,
    businessHours: {
      ...fallback.businessHours,
      enabled:
        ticket?.sla?.businessHoursEnabled !== undefined
          ? ticket.sla.businessHoursEnabled
          : fallback.businessHours.enabled,
      timezone: ticket?.sla?.timezone || fallback.businessHours.timezone,
    },
  };
}

function computeTicketSlaSnapshot(ticket, policyInput = null, nowInput = new Date()) {
  if (!ticket) return null;
  const now = new Date(nowInput);
  const policy = resolveEffectivePolicy(ticket, policyInput);
  const createdAt = ticket.createdAt ? new Date(ticket.createdAt) : now;
  const pauseHistory = ticket.sla?.pauseHistory || [];
  const bh = policy.businessHours || { enabled: false, timezone: "UTC" };
  const warningThreshold = Number(policy.warningThresholdPercent || ticket.sla?.warningThresholdPercent || 75);

  const responseTargetMin = Number(policy.firstResponseMinutes || ticket.sla?.firstResponseMinutes || 240);
  const resolutionTargetMin = Number(policy.resolutionMinutes || ticket.sla?.resolutionMinutes || 1440);
  const responseTargetMs = responseTargetMin * MINUTE_MS;
  const resolutionTargetMs = resolutionTargetMin * MINUTE_MS;

  const isTerminal = ["Resolved", "Closed", "Cancelled"].includes(ticket.status);
  const isPaused = Boolean(
    !isTerminal && (ticket.sla?.isPaused || ticket.approvalStatus === "Pending Approval"),
  );
  const pauseReason = isPaused
    ? ticket.sla?.pauseReason || (ticket.approvalStatus === "Pending Approval" ? "Pending Approval" : "Paused")
    : "";

  const effectiveActiveEnd = isPaused
    ? new Date(ticket.sla?.pausedAt || ticket.updatedAt || now)
    : now;

  // --- First Response metric ---
  let responseStatus = "On Track";
  let responseElapsedMs = 0;
  let responseDueAt = ticket.sla?.responseDueAt ? new Date(ticket.sla.responseDueAt) : null;

  if (ticket.firstResponseAt) {
    responseElapsedMs = calculateActiveElapsedMs(createdAt, ticket.firstResponseAt, bh, pauseHistory);
    const breached = Boolean(ticket.sla?.responseBreached) || responseElapsedMs > responseTargetMs;
    responseStatus = breached ? "Breached" : "Met";
  } else if (ticket.status === "Cancelled") {
    responseElapsedMs = calculateActiveElapsedMs(createdAt, ticket.updatedAt || now, bh, pauseHistory);
    responseStatus = ticket.sla?.responseBreached ? "Breached" : "Stopped";
  } else if (ticket.status === "Resolved" || ticket.status === "Closed") {
    const endPoint = ticket.closedAt || ticket.resolvedAt || ticket.updatedAt || now;
    responseElapsedMs = calculateActiveElapsedMs(createdAt, endPoint, bh, pauseHistory);
    responseStatus = ticket.sla?.responseBreached || responseElapsedMs > responseTargetMs ? "Breached" : "Stopped";
  } else if (isPaused) {
    responseElapsedMs = calculateActiveElapsedMs(createdAt, effectiveActiveEnd, bh, pauseHistory);
    responseStatus = ticket.sla?.responseBreached ? "Breached" : "Paused";
    responseDueAt = null;
  } else {
    responseElapsedMs = calculateActiveElapsedMs(createdAt, now, bh, pauseHistory);
    responseDueAt = responseDueAt || calculateDueDate(createdAt, responseTargetMin, bh, pauseHistory);
    const percentUsed = responseTargetMs > 0 ? Math.min(999, Math.round((responseElapsedMs / responseTargetMs) * 100)) : 0;
    if (ticket.sla?.responseBreached || responseElapsedMs > responseTargetMs) {
      responseStatus = "Breached";
    } else if (percentUsed >= warningThreshold) {
      responseStatus = "At Risk";
    }
  }

  const responseRemainingMs = responseTargetMs - responseElapsedMs;
  const responsePercentUsed = responseTargetMs > 0 ? Math.round((responseElapsedMs / responseTargetMs) * 100) : 0;

  // --- Resolution metric ---
  let resolutionStatus = "On Track";
  let resolutionElapsedMs = 0;
  let resolutionDueAt = ticket.sla?.resolutionDueAt ? new Date(ticket.sla.resolutionDueAt) : null;

  if (ticket.status === "Resolved" && ticket.resolvedAt) {
    resolutionElapsedMs = calculateActiveElapsedMs(createdAt, ticket.resolvedAt, bh, pauseHistory);
    const breached = Boolean(ticket.sla?.resolutionBreached) || resolutionElapsedMs > resolutionTargetMs;
    resolutionStatus = breached ? "Breached" : "Met";
  } else if (ticket.status === "Closed") {
    const stopPoint = ticket.closedAt || ticket.resolvedAt || ticket.updatedAt || now;
    resolutionElapsedMs = calculateActiveElapsedMs(createdAt, stopPoint, bh, pauseHistory);
    const breached = Boolean(ticket.sla?.resolutionBreached) || (ticket.sla?.resolutionMet === false);
    resolutionStatus = ticket.sla?.resolutionMet === true && !breached ? "Met" : breached ? "Breached" : "Stopped";
  } else if (ticket.status === "Cancelled") {
    resolutionElapsedMs = calculateActiveElapsedMs(createdAt, ticket.updatedAt || now, bh, pauseHistory);
    resolutionStatus = ticket.sla?.resolutionBreached ? "Breached" : "Stopped";
  } else if (isPaused) {
    resolutionElapsedMs = calculateActiveElapsedMs(createdAt, effectiveActiveEnd, bh, pauseHistory);
    resolutionStatus = ticket.sla?.resolutionBreached ? "Breached" : "Paused";
    resolutionDueAt = null;
  } else {
    resolutionElapsedMs = calculateActiveElapsedMs(createdAt, now, bh, pauseHistory);
    resolutionDueAt = resolutionDueAt || calculateDueDate(createdAt, resolutionTargetMin, bh, pauseHistory);
    const percentUsed = resolutionTargetMs > 0 ? Math.min(999, Math.round((resolutionElapsedMs / resolutionTargetMs) * 100)) : 0;
    if (ticket.sla?.resolutionBreached || resolutionElapsedMs > resolutionTargetMs) {
      resolutionStatus = "Breached";
    } else if (percentUsed >= warningThreshold) {
      resolutionStatus = "At Risk";
    }
  }

  const resolutionRemainingMs = resolutionTargetMs - resolutionElapsedMs;
  const resolutionPercentUsed = resolutionTargetMs > 0 ? Math.round((resolutionElapsedMs / resolutionTargetMs) * 100) : 0;

  let overallStatus = "On Track";
  if (responseStatus === "Breached" || resolutionStatus === "Breached") {
    overallStatus = "Breached";
  } else if (responseStatus === "At Risk" || resolutionStatus === "At Risk") {
    overallStatus = "At Risk";
  } else if (isPaused) {
    overallStatus = "Paused";
  } else if (ticket.status === "Resolved" && resolutionStatus === "Met") {
    overallStatus = "Met";
  } else if (ticket.status === "Closed" || ticket.status === "Cancelled") {
    overallStatus = resolutionStatus;
  }

  return {
    policyName: policy.name || `${ticket.priority} SLA`,
    priority: ticket.priority,
    businessHoursEnabled: Boolean(bh.enabled),
    timezone: bh.timezone || "UTC",
    warningThresholdPercent: warningThreshold,
    isPaused,
    pauseReason,
    overallStatus,
    evaluatedAt: now.toISOString(),
    response: {
      targetMinutes: responseTargetMin,
      dueAt: responseDueAt ? responseDueAt.toISOString() : null,
      completedAt: ticket.firstResponseAt ? new Date(ticket.firstResponseAt).toISOString() : null,
      elapsedMs: responseElapsedMs,
      remainingMs: responseRemainingMs,
      percentUsed: responsePercentUsed,
      status: responseStatus,
    },
    resolution: {
      targetMinutes: resolutionTargetMin,
      dueAt: resolutionDueAt ? resolutionDueAt.toISOString() : null,
      completedAt: ticket.resolvedAt ? new Date(ticket.resolvedAt).toISOString() : null,
      elapsedMs: resolutionElapsedMs,
      remainingMs: resolutionRemainingMs,
      percentUsed: resolutionPercentUsed,
      status: resolutionStatus,
    },
  };
}

function attachSlaSnapshot(ticket, policyMapOrPolicy = null, now = new Date()) {
  if (!ticket) return ticket;
  const plain = typeof ticket.toObject === "function"
    ? ticket.toObject({ flattenMaps: true })
    : { ...ticket };
  const policy =
    policyInputFromMap(policyMapOrPolicy, plain.priority);
  plain.slaSnapshot = computeTicketSlaSnapshot(plain, policy, now);
  return plain;
}

function policyInputFromMap(policyMapOrPolicy, priority) {
  if (!policyMapOrPolicy) return null;
  if (policyMapOrPolicy instanceof Map) return policyMapOrPolicy.get(priority) || null;
  return policyMapOrPolicy;
}

function openPauseInterval(ticket, reason, at) {
  if (!ticket.sla) ticket.sla = {};
  if (!Array.isArray(ticket.sla.pauseHistory)) ticket.sla.pauseHistory = [];
  const hasOpen = ticket.sla.pauseHistory.some((entry) => !entry.resumedAt);
  if (!hasOpen) {
    ticket.sla.pauseHistory.push({ pausedAt: at, resumedAt: null, reason });
  }
  ticket.sla.isPaused = true;
  ticket.sla.pausedAt = at;
  ticket.sla.pauseReason = reason;
}

function closeOpenPauseIntervals(ticket, at) {
  if (!ticket.sla) ticket.sla = {};
  if (Array.isArray(ticket.sla.pauseHistory)) {
    for (const entry of ticket.sla.pauseHistory) {
      if (!entry.resumedAt) entry.resumedAt = at;
    }
  }
  ticket.sla.isPaused = false;
  ticket.sla.pausedAt = null;
  ticket.sla.pauseReason = "";
}

async function applyTicketSlaSync(ticket, options = {}) {
  const {
    now = new Date(),
    actor = null,
    recordFirstResponse = false,
    pauseReason = null,
    resume = false,
  } = options;

  const policy = await getPolicyForPriority(ticket.priority);
  if (!ticket.sla) ticket.sla = {};
  if (!Array.isArray(ticket.sla.pauseHistory)) ticket.sla.pauseHistory = [];

  ticket.sla.policy = policy._id || ticket.sla.policy || null;
  ticket.sla.policyName = policy.name;
  ticket.sla.firstResponseMinutes = policy.firstResponseMinutes;
  ticket.sla.resolutionMinutes = policy.resolutionMinutes;
  ticket.sla.warningThresholdPercent = policy.warningThresholdPercent;
  ticket.sla.businessHoursEnabled = Boolean(policy.businessHours?.enabled);
  ticket.sla.timezone = policy.businessHours?.timezone || "UTC";
  ticket.sla.lastEvaluatedAt = now;

  if (recordFirstResponse && !ticket.firstResponseAt && ["ADMIN", "AGENT"].includes(actor?.role)) {
    ticket.firstResponseAt = now;
    const responseElapsed = calculateActiveElapsedMs(
      ticket.createdAt || now,
      now,
      policy.businessHours,
      ticket.sla.pauseHistory,
    );
    const responseTargetMs = policy.firstResponseMinutes * MINUTE_MS;
    ticket.sla.responseMet = !ticket.sla.responseBreached && responseElapsed <= responseTargetMs;
  }

  if (resume) {
    closeOpenPauseIntervals(ticket, now);
    if (["Open", "In Progress"].includes(ticket.status) && !ticket.sla.resolutionBreached) {
      ticket.sla.resolutionMet = null;
    }
  } else if (pauseReason) {
    openPauseInterval(ticket, pauseReason, now);
  }

  // Automatic status-based pause/completion alignment
  if (ticket.status === "Resolved") {
    if (!ticket.resolvedAt) ticket.resolvedAt = now;
    const resolutionElapsed = calculateActiveElapsedMs(
      ticket.createdAt || now,
      ticket.resolvedAt,
      policy.businessHours,
      ticket.sla.pauseHistory,
    );
    const resolutionTargetMs = policy.resolutionMinutes * MINUTE_MS;
    const breached = Boolean(ticket.sla.resolutionBreached) || resolutionElapsed > resolutionTargetMs;
    if (breached && !ticket.sla.resolutionBreached) {
      ticket.sla.resolutionBreached = true;
      ticket.sla.resolutionBreachedAt = ticket.resolvedAt;
    }
    ticket.sla.resolutionMet = !breached;
    closeOpenPauseIntervals(ticket, ticket.resolvedAt);
    openPauseInterval(ticket, "Resolved", ticket.resolvedAt);
    ticket.sla.responseDueAt = null;
    ticket.sla.resolutionDueAt = null;
  } else if (ticket.status === "Closed") {
    if (!ticket.closedAt) ticket.closedAt = now;
    closeOpenPauseIntervals(ticket, ticket.closedAt);
    openPauseInterval(ticket, "Closed", ticket.closedAt);
    ticket.sla.responseDueAt = null;
    ticket.sla.resolutionDueAt = null;
  } else if (ticket.status === "Cancelled") {
    closeOpenPauseIntervals(ticket, now);
    openPauseInterval(ticket, "Cancelled", now);
    ticket.sla.responseDueAt = null;
    ticket.sla.resolutionDueAt = null;
  } else {
    // Active (Open / In Progress)
    if (ticket.approvalStatus === "Pending Approval") {
      openPauseInterval(ticket, "Pending Approval", ticket.createdAt || now);
    }
    const bh = policy.businessHours;
    const pauses = ticket.sla.pauseHistory;
    ticket.sla.responseDueAt = ticket.firstResponseAt
      ? null
      : calculateDueDate(ticket.createdAt || now, policy.firstResponseMinutes, bh, pauses);
    ticket.sla.resolutionDueAt = calculateDueDate(ticket.createdAt || now, policy.resolutionMinutes, bh, pauses);
  }

  await ticket.save();
  if (!["Resolved", "Closed", "Cancelled"].includes(ticket.status) && !ticket.sla.isPaused) {
    await evaluateSingleTicketRules(ticket, policy, now);
  }
  return ticket;
}

async function resyncTicketsForPriority(priority, now = new Date()) {
  const tickets = await Ticket.find({
    priority,
    status: { $in: ["Open", "In Progress"] },
  });
  for (const ticket of tickets) {
    await applyTicketSlaSync(ticket, { now });
  }
  return tickets.length;
}

async function resolveSlaNotificationRecipients(ticket, policy) {
  const recipientIds = new Set();
  if (policy.escalationRules?.notifyAssignee !== false && ticket.assignedTo) {
    recipientIds.add(ticket.assignedTo.toString());
  }
  if (policy.escalationRules?.notifyAdmins !== false || !ticket.assignedTo) {
    const admins = await User.find({ role: "ADMIN" }).select("_id");
    for (const admin of admins) recipientIds.add(admin._id.toString());
  }
  return Array.from(recipientIds);
}

async function applyEscalationRuleIfNeeded(ticket, policy, { isBreach, breachType, now }) {
  const rules = policy.escalationRules || {};
  const shouldEscalate = isBreach ? Boolean(rules.escalateOnBreach) : Boolean(rules.escalateOnWarning);
  const targetLevel = isBreach
    ? Number(rules.breachEscalationLevel || 2)
    : Number(rules.warningEscalationLevel || 1);

  let escalated = false;
  let newEscalationLevel = ticket.escalationLevel || 0;
  let autoAssignedAdmin = null;

  if (shouldEscalate) {
    const updateOps = {};
    if ((ticket.escalationLevel || 0) < targetLevel) {
      updateOps.escalationLevel = targetLevel;
      updateOps.escalatedAt = now;
      updateOps.escalationReason = isBreach
        ? `Auto-escalated due to ${breachType} SLA breach`
        : `Auto-escalated on ${breachType} SLA warning threshold`;
      if (ticket.status === "Open") updateOps.status = "In Progress";
      escalated = true;
      newEscalationLevel = targetLevel;
    }

    if (rules.autoAssignAdmin && !ticket.assignedTo) {
      const candidate = await User.findOne({ _id: rules.autoAssignAdmin, role: { $in: ["ADMIN", "AGENT"] } }).select("_id name");
      if (candidate) {
        updateOps.assignedTo = candidate._id;
        autoAssignedAdmin = candidate;
      }
    }

    if (Object.keys(updateOps).length) {
      const previousLevel = ticket.escalationLevel || 0;
      const previousStatus = ticket.status;
      await Ticket.findByIdAndUpdate(ticket._id, { $set: updateOps });
      Object.assign(ticket, updateOps);
      if (escalated) {
        await recordActivity({
          ticket: ticket._id,
          performedBy: null,
          action: "escalated",
          previousValue: `L${previousLevel}`,
          newValue: `L${targetLevel} · ${updateOps.escalationReason}`,
        });
      }
      if (updateOps.status && updateOps.status !== previousStatus) {
        const statusActivity = await recordActivity({
          ticket: ticket._id,
          performedBy: null,
          action: "status_changed",
          previousValue: previousStatus,
          newValue: updateOps.status,
        });
        await notifyTicketParticipants({
          ticket,
          type: "ticket_status_changed",
          title: `${ticket.ticketNumber} status changed`,
          message: `Status changed from ${previousStatus} to ${updateOps.status} after SLA escalation.`,
          eventKey: `ticket-status:${statusActivity._id}`,
        });
        await processTicketChangeEvents(
          ticket,
          { priority: ticket.priority, status: previousStatus, category: ticket.category },
          `sla-escalation:${statusActivity._id}`,
        );
      }
      if (autoAssignedAdmin) {
        const assignmentActivity = await recordActivity({
          ticket: ticket._id,
          performedBy: null,
          action: "assigned",
          previousValue: "Unassigned",
          newValue: autoAssignedAdmin.name,
        });
        await notifyUsers({
          recipients: [autoAssignedAdmin._id],
          type: "ticket_assigned",
          title: `Assigned: ${ticket.ticketNumber}`,
          message: `You were assigned "${ticket.title}" (${ticket.priority}) by an SLA escalation rule.`,
          eventKey: `ticket-assigned:${assignmentActivity._id}`,
          ticketId: ticket._id,
        });
      }
    }
  }

  return { escalated, escalationLevel: newEscalationLevel };
}

async function evaluateSingleTicketRules(ticket, policyInput = null, nowInput = new Date()) {
  const now = new Date(nowInput);
  const policy = policyInput || (await getPolicyForPriority(ticket.priority));
  const snapshot = computeTicketSlaSnapshot(ticket, policy, now);
  if (!snapshot || snapshot.isPaused || ["Resolved", "Closed", "Cancelled"].includes(ticket.status)) {
    return { warnings: 0, breaches: 0, escalations: 0 };
  }

  let warnings = 0;
  let breaches = 0;
  let escalations = 0;
  const cycle = ticket.reopenedCount || 0;

  const checks = [
    {
      key: "response",
      breachType: "First Response",
      metric: snapshot.response,
      skip: Boolean(ticket.firstResponseAt),
      breachedFlag: "sla.responseBreached",
      breachedAtField: "sla.responseBreachedAt",
      metField: "sla.responseMet",
      warningField: "sla.responseWarningSentAt",
    },
    {
      key: "resolution",
      breachType: "Resolution",
      metric: snapshot.resolution,
      skip: Boolean(ticket.resolvedAt),
      breachedFlag: "sla.resolutionBreached",
      breachedAtField: "sla.resolutionBreachedAt",
      metField: "sla.resolutionMet",
      warningField: "sla.resolutionWarningSentAt",
    },
  ];

  for (const check of checks) {
    if (check.skip) continue;

    if (check.metric.status === "Breached") {
      // Atomic guard guarantees exactly one breach event & notification per cycle
      const claimed = await Ticket.findOneAndUpdate(
        { _id: ticket._id, [check.breachedFlag]: { $ne: true } },
        {
          $set: {
            [check.breachedFlag]: true,
            [check.breachedAtField]: now,
            [check.metField]: false,
            "sla.lastEvaluatedAt": now,
          },
        },
        { returnDocument: "after" },
      );

      if (claimed) {
        breaches += 1;
        ticket.sla[check.key === "response" ? "responseBreached" : "resolutionBreached"] = true;
        ticket.sla[check.key === "response" ? "responseBreachedAt" : "resolutionBreachedAt"] = now;

        const overdueMinutes = Math.max(1, Math.round(Math.abs(check.metric.remainingMs) / MINUTE_MS));
        const { escalated, escalationLevel } = await applyEscalationRuleIfNeeded(ticket, policy, {
          isBreach: true,
          breachType: check.breachType,
          now,
        });
        if (escalated) escalations += 1;

        try {
          await SLABreach.create({
            ticket: ticket._id,
            ticketNumber: ticket.ticketNumber,
            ticketTitle: ticket.title,
            priority: ticket.priority,
            severity: ticket.severity,
            policy: policy._id || null,
            policyName: policy.name,
            breachType: check.breachType,
            cycle,
            targetMinutes: check.metric.targetMinutes,
            dueAt: check.metric.dueAt ? new Date(check.metric.dueAt) : now,
            breachedAt: now,
            overdueMinutes,
            assignedTo: ticket.assignedTo || null,
            escalationTriggered: escalated,
            escalationLevel,
          });
        } catch (err) {
          if (err?.code !== 11000) throw err;
        }

        await recordActivity({
          ticket: ticket._id,
          performedBy: null,
          action: "sla_breached",
          newValue: `${check.breachType} SLA breached (${overdueMinutes}m overdue)`,
        });

        const recipients = await resolveSlaNotificationRecipients(ticket, policy);
        const eventKey = `sla:${ticket._id}:${cycle}:${check.key}:breach`;
        await notifyUsers({
          recipients,
          type: "sla_breach",
          title: `SLA Breached: ${ticket.ticketNumber}`,
          message: `${check.breachType} target (${check.metric.targetMinutes}m) breached for "${ticket.title}" (${ticket.priority}).`,
          eventKey,
          ticketId: ticket._id,
        });
        await processAutomationEvent({
          ticket,
          trigger: "sla_threshold_reached",
          eventKey,
          metadata: { threshold: "breach", metric: check.key },
        });
      }
    } else if (check.metric.status === "At Risk") {
      const claimed = await Ticket.findOneAndUpdate(
        {
          _id: ticket._id,
          [check.warningField]: null,
          [check.breachedFlag]: { $ne: true },
        },
        { $set: { [check.warningField]: now, "sla.lastEvaluatedAt": now } },
        { returnDocument: "after" },
      );

      if (claimed) {
        warnings += 1;
        ticket.sla[check.key === "response" ? "responseWarningSentAt" : "resolutionWarningSentAt"] = now;

        const remainingMinutes = Math.max(0, Math.round(check.metric.remainingMs / MINUTE_MS));
        const { escalated } = await applyEscalationRuleIfNeeded(ticket, policy, {
          isBreach: false,
          breachType: check.breachType,
          now,
        });
        if (escalated) escalations += 1;

        await recordActivity({
          ticket: ticket._id,
          performedBy: null,
          action: "sla_warning",
          newValue: `${check.breachType} SLA warning (${remainingMinutes}m remaining, ${check.metric.percentUsed}% used)`,
        });

        const recipients = await resolveSlaNotificationRecipients(ticket, policy);
        const eventKey = `sla:${ticket._id}:${cycle}:${check.key}:warning`;
        await notifyUsers({
          recipients,
          type: "sla_warning",
          title: `SLA Warning: ${ticket.ticketNumber}`,
          message: `${check.breachType} SLA at ${check.metric.percentUsed}% (~${remainingMinutes}m left) for "${ticket.title}".`,
          eventKey,
          ticketId: ticket._id,
        });
        await processAutomationEvent({
          ticket,
          trigger: "sla_threshold_reached",
          eventKey,
          metadata: { threshold: "warning", metric: check.key },
        });
      }
    }
  }

  return { warnings, breaches, escalations };
}

async function evaluateActiveTicketSlas(nowInput = new Date()) {
  const now = new Date(nowInput);
  const policyMap = await getPolicyMap();
  const activeTicketCursor = Ticket.find({
    status: { $in: ["Open", "In Progress"] },
    approvalStatus: { $ne: "Pending Approval" },
    "sla.isPaused": { $ne: true },
  }).cursor({ batchSize: 250 });

  let warningsTriggered = 0;
  let breachesDetected = 0;
  let escalationsTriggered = 0;
  let evaluatedCount = 0;

  for await (const ticket of activeTicketCursor) {
    evaluatedCount += 1;
    const policy = policyMap.get(ticket.priority) || (await getPolicyForPriority(ticket.priority));
    // Ensure tickets created prior to SLA initialization get synced cleanly
    if (!ticket.sla?.policyName) {
      await applyTicketSlaSync(ticket, { now });
    }
    const result = await evaluateSingleTicketRules(ticket, policy, now);
    warningsTriggered += result.warnings;
    breachesDetected += result.breaches;
    escalationsTriggered += result.escalations;
  }

  return {
    evaluatedAt: now.toISOString(),
    evaluatedCount,
    warningsTriggered,
    breachesDetected,
    escalationsTriggered,
  };
}

let schedulerTimer = null;
let schedulerRunning = false;

function startSlaScheduler(intervalMs = Number(process.env.SLA_EVALUATION_INTERVAL_MS) || 60000) {
  if (schedulerTimer || intervalMs <= 0) return;
  schedulerTimer = setInterval(async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      await evaluateActiveTicketSlas(new Date());
    } catch (error) {
      console.error("SLA background evaluation failed:", error.message);
    } finally {
      schedulerRunning = false;
    }
  }, intervalMs);
  if (typeof schedulerTimer.unref === "function") {
    schedulerTimer.unref();
  }
}

function stopSlaScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  DEFAULT_SLA_POLICIES,
  resetSlaSeedFlag,
  ensureDefaultPolicies,
  getPolicyMap,
  getPolicyForPriority,
  getZonedParts,
  zonedWallClockToUtc,
  calculateActiveElapsedMs,
  calculateDueDate,
  computeTicketSlaSnapshot,
  attachSlaSnapshot,
  applyTicketSlaSync,
  resyncTicketsForPriority,
  evaluateSingleTicketRules,
  evaluateActiveTicketSlas,
  startSlaScheduler,
  stopSlaScheduler,
};
