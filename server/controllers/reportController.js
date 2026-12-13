const mongoose = require("mongoose");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { Ticket, categories, priorities, statuses, ticketTypes } = require("../models/Ticket");
const { Asset, assetTypes, assetStatuses } = require("../models/Asset");
const Feedback = require("../models/Feedback");
const { Team } = require("../models/Team");
const User = require("../models/User");
const { sendSuccess } = require("../utils/responses");

const reportTypes = [
  "ticket-volume",
  "resolution-performance",
  "sla-compliance",
  "priority-distribution",
  "category-distribution",
  "team-workload",
  "agent-workload",
  "customer-satisfaction",
  "incident-trends",
  "asset-inventory",
];
const activeStatuses = ["Open", "In Progress"];
const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

function rangeFilter(field, from, to) {
  const range = {};
  if (from) range.$gte = new Date(from);
  if (to) {
    const end = new Date(to);
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) end.setUTCHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return Object.keys(range).length ? { [field]: range } : {};
}

function parseFilters(query) {
  const from = query.from || "";
  const to = query.to || "";
  if (from && to && new Date(from) > new Date(to)) {
    throw httpError("Start date must be on or before end date", 422);
  }
  return {
    from,
    to,
    category: query.category || "",
    priority: query.priority || "",
    status: query.status || "",
    type: query.type || "",
    teamId: query.teamId ? new mongoose.Types.ObjectId(query.teamId) : null,
    agentId: query.agentId ? new mongoose.Types.ObjectId(query.agentId) : null,
    assetType: query.assetType || "",
    assetStatus: query.assetStatus || "",
  };
}

function ticketCriteria(filters) {
  return {
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.priority ? { priority: filters.priority } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.teamId ? { team: filters.teamId } : {}),
    ...(filters.agentId ? { assignedTo: filters.agentId } : {}),
  };
}

function andFilters(...conditions) {
  const present = conditions.filter((condition) => Object.keys(condition).length > 0);
  if (!present.length) return {};
  return present.length === 1 ? present[0] : { $and: present };
}

function ticketCreatedFilter(filters) {
  return andFilters(ticketCriteria(filters), rangeFilter("createdAt", filters.from, filters.to));
}

function resolvedTicketFilter(filters) {
  return andFilters(
    ticketCriteria(filters),
    rangeFilter("resolvedAt", filters.from, filters.to),
    { resolvedAt: { $ne: null } },
    { $expr: { $gte: ["$resolvedAt", "$createdAt"] } },
  );
}

function assetFilter(filters) {
  return andFilters(
    rangeFilter("createdAt", filters.from, filters.to),
    filters.assetType ? { assetType: filters.assetType } : {},
    filters.assetStatus ? { status: filters.assetStatus } : {},
  );
}

function periodFor(filters) {
  if (!filters.from) return "month";
  const start = new Date(filters.from);
  const end = filters.to ? new Date(filters.to) : new Date();
  return end.getTime() - start.getTime() > 183 * 24 * 60 * 60 * 1000 ? "month" : "day";
}

function periodKey(field, period) {
  return {
    $dateToString: {
      format: period === "day" ? "%Y-%m-%d" : "%Y-%m",
      date: `$${field}`,
      timezone: "UTC",
    },
  };
}

function ticketVolumePipeline(filters, period) {
  return [
    { $match: ticketCreatedFilter(filters) },
    { $group: { _id: periodKey("createdAt", period), count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, period: "$_id", count: 1 } },
  ];
}

function resolutionPipeline(filters, period) {
  return [
    { $match: resolvedTicketFilter(filters) },
    { $addFields: { durationMs: { $subtract: ["$resolvedAt", "$createdAt"] } } },
    {
      $facet: {
        summary: [
          { $group: { _id: null, count: { $sum: 1 }, averageMs: { $avg: "$durationMs" } } },
        ],
        trend: [
          {
            $group: {
              _id: periodKey("resolvedAt", period),
              count: { $sum: 1 },
              averageMs: { $avg: "$durationMs" },
            },
          },
          { $sort: { _id: 1 } },
        ],
        byPriority: [
          {
            $group: {
              _id: "$priority",
              count: { $sum: 1 },
              averageMs: { $avg: "$durationMs" },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ];
}

function resolutionTrendPipeline(filters, period) {
  return [
    { $match: resolvedTicketFilter(filters) },
    { $addFields: { durationMs: { $subtract: ["$resolvedAt", "$createdAt"] } } },
    {
      $group: {
        _id: periodKey("resolvedAt", period),
        count: { $sum: 1 },
        averageMs: { $avg: "$durationMs" },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, period: "$_id", count: 1, averageMs: 1 } },
  ];
}

function slaOutcomeExpressions(metric) {
  const metField = `$sla.${metric}Met`;
  const breachedField = `$sla.${metric}Breached`;
  const measured = {
    $or: [
      { $eq: [metField, true] },
      { $eq: [metField, false] },
      { $eq: [breachedField, true] },
    ],
  };
  const passed = { $and: [{ $eq: [metField, true] }, { $ne: [breachedField, true] }] };
  const failed = {
    $and: [
      measured,
      { $or: [{ $eq: [metField, false] }, { $eq: [breachedField, true] }] },
    ],
  };
  return { measured, passed, failed };
}

function slaPipeline(filters) {
  const response = slaOutcomeExpressions("response");
  const resolution = slaOutcomeExpressions("resolution");
  return [
    { $match: ticketCreatedFilter(filters) },
    {
      $group: {
        _id: "$priority",
        responseMeasured: { $sum: { $cond: [response.measured, 1, 0] } },
        responseMet: { $sum: { $cond: [response.passed, 1, 0] } },
        responseBreached: { $sum: { $cond: [response.failed, 1, 0] } },
        resolutionMeasured: { $sum: { $cond: [resolution.measured, 1, 0] } },
        resolutionMet: { $sum: { $cond: [resolution.passed, 1, 0] } },
        resolutionBreached: { $sum: { $cond: [resolution.failed, 1, 0] } },
      },
    },
    {
      $match: {
        $expr: { $gt: [{ $add: ["$responseMeasured", "$resolutionMeasured"] }, 0] },
      },
    },
    { $sort: { _id: 1 } },
  ];
}

function formatSlaRow(row) {
  const responseMeasured = row.responseMeasured || 0;
  const responseMet = row.responseMet || 0;
  const resolutionMeasured = row.resolutionMeasured || 0;
  const resolutionMet = row.resolutionMet || 0;
  const measured = responseMeasured + resolutionMeasured;
  const met = responseMet + resolutionMet;
  return {
    priority: row._id,
    responseMeasured,
    responseMet,
    responseBreached: row.responseBreached || 0,
    responseCompliance: responseMeasured ? Number(((responseMet / responseMeasured) * 100).toFixed(1)) : null,
    resolutionMeasured,
    resolutionMet,
    resolutionBreached: row.resolutionBreached || 0,
    resolutionCompliance: resolutionMeasured
      ? Number(((resolutionMet / resolutionMeasured) * 100).toFixed(1))
      : null,
    measured,
    met,
    breached: row.responseBreached + row.resolutionBreached,
    compliance: measured ? Number(((met / measured) * 100).toFixed(1)) : null,
  };
}

function sumSlaRows(rows) {
  const combined = rows.reduce(
    (total, row) => ({
      responseMeasured: total.responseMeasured + row.responseMeasured,
      responseMet: total.responseMet + row.responseMet,
      responseBreached: total.responseBreached + row.responseBreached,
      resolutionMeasured: total.resolutionMeasured + row.resolutionMeasured,
      resolutionMet: total.resolutionMet + row.resolutionMet,
      resolutionBreached: total.resolutionBreached + row.resolutionBreached,
    }),
    {
      responseMeasured: 0,
      responseMet: 0,
      responseBreached: 0,
      resolutionMeasured: 0,
      resolutionMet: 0,
      resolutionBreached: 0,
    },
  );
  return formatSlaRow({ _id: "Overall", ...combined });
}

function teamWorkloadPipeline(filters) {
  const activeFilter = andFilters(ticketCreatedFilter(filters), { status: { $in: activeStatuses } }, { team: { $ne: null } });
  return [
    { $match: activeFilter },
    {
      $group: {
        _id: "$team",
        activeTickets: { $sum: 1 },
        open: { $sum: { $cond: [{ $eq: ["$status", "Open"] }, 1, 0] } },
        inProgress: { $sum: { $cond: [{ $eq: ["$status", "In Progress"] }, 1, 0] } },
        criticalActive: { $sum: { $cond: [{ $eq: ["$priority", "Critical"] }, 1, 0] } },
        slaBreachedActive: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $eq: ["$sla.responseBreached", true] },
                  { $eq: ["$sla.resolutionBreached", true] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    { $lookup: { from: "teams", localField: "_id", foreignField: "_id", as: "team" } },
    { $unwind: "$team" },
    {
      $project: {
        _id: 0,
        teamId: "$team._id",
        teamName: "$team.name",
        activeTickets: 1,
        open: 1,
        inProgress: 1,
        criticalActive: 1,
        slaBreachedActive: 1,
      },
    },
    { $sort: { activeTickets: -1, teamName: 1 } },
  ];
}

function agentWorkloadPipeline(filters) {
  const activeFilter = andFilters(
    ticketCreatedFilter(filters),
    { status: { $in: activeStatuses } },
    { assignedTo: { $ne: null } },
  );
  return [
    { $match: activeFilter },
    {
      $group: {
        _id: "$assignedTo",
        activeTickets: { $sum: 1 },
        open: { $sum: { $cond: [{ $eq: ["$status", "Open"] }, 1, 0] } },
        inProgress: { $sum: { $cond: [{ $eq: ["$status", "In Progress"] }, 1, 0] } },
        criticalActive: { $sum: { $cond: [{ $eq: ["$priority", "Critical"] }, 1, 0] } },
        slaBreachedActive: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $eq: ["$sla.responseBreached", true] },
                  { $eq: ["$sla.resolutionBreached", true] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "agent" } },
    { $unwind: "$agent" },
    { $match: { "agent.role": { $in: ["AGENT", "ADMIN"] } } },
    {
      $project: {
        _id: 0,
        agentId: "$agent._id",
        agentName: "$agent.name",
        role: "$agent.role",
        activeTickets: 1,
        open: 1,
        inProgress: 1,
        criticalActive: 1,
        slaBreachedActive: 1,
      },
    },
    { $sort: { activeTickets: -1, agentName: 1 } },
  ];
}

function incidentTrendPipeline(filters, period) {
  return [
    { $match: andFilters(ticketCreatedFilter(filters), { type: "Incident" }) },
    {
      $group: {
        _id: periodKey("createdAt", period),
        incidents: { $sum: 1 },
        majorIncidents: { $sum: { $cond: [{ $eq: ["$isMajorIncident", true] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, period: "$_id", incidents: 1, majorIncidents: 1 } },
  ];
}

function feedbackStages(filters) {
  const feedbackMatch = andFilters(
    rangeFilter("submittedAt", filters.from, filters.to),
    filters.agentId ? { agent: filters.agentId } : {},
  );
  const stages = [
    { $match: feedbackMatch },
    { $lookup: { from: "tickets", localField: "ticket", foreignField: "_id", as: "ticketRecord" } },
    { $unwind: "$ticketRecord" },
  ];
  const ticketMatch = {
    ...(filters.category ? { "ticketRecord.category": filters.category } : {}),
    ...(filters.priority ? { "ticketRecord.priority": filters.priority } : {}),
    ...(filters.status ? { "ticketRecord.status": filters.status } : {}),
    ...(filters.type ? { "ticketRecord.type": filters.type } : {}),
    ...(filters.teamId ? { "ticketRecord.team": filters.teamId } : {}),
  };
  if (Object.keys(ticketMatch).length) stages.push({ $match: ticketMatch });
  return stages;
}

function satisfactionPipeline(filters, period) {
  return [
    ...feedbackStages(filters),
    {
      $facet: {
        summary: [
          { $group: { _id: null, count: { $sum: 1 }, averageRating: { $avg: "$rating" } } },
        ],
        distribution: [
          { $group: { _id: "$rating", count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        trend: [
          {
            $group: {
              _id: periodKey("submittedAt", period),
              count: { $sum: 1 },
              averageRating: { $avg: "$rating" },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ];
}

function assetSummaryPipeline(filters) {
  return [
    { $match: assetFilter(filters) },
    {
      $facet: {
        summary: [{ $count: "total" }],
        byType: [{ $group: { _id: "$assetType", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
      },
    },
  ];
}

function roundHours(milliseconds) {
  return milliseconds === null || milliseconds === undefined
    ? null
    : Number((milliseconds / 3600000).toFixed(2));
}

async function getReports(req, res) {
  const filters = parseFilters(req.query);
  const period = periodFor(filters);
  const createdFilter = ticketCreatedFilter(filters);
  const activeFilter = andFilters(createdFilter, { status: { $in: activeStatuses } });

  const [
    ticketVolume,
    resolutionFacets,
    slaRowsRaw,
    priorityRows,
    categoryRows,
    teamWorkload,
    agentWorkload,
    satisfactionFacets,
    incidentTrends,
    assetFacets,
    ticketsCreated,
    activeTickets,
    unassignedActiveTickets,
    teams,
    agents,
  ] = await Promise.all([
    Ticket.aggregate(ticketVolumePipeline(filters, period)).allowDiskUse(true),
    Ticket.aggregate(resolutionPipeline(filters, period)).allowDiskUse(true),
    Ticket.aggregate(slaPipeline(filters)).allowDiskUse(true),
    Ticket.aggregate([
      { $match: createdFilter },
      { $group: { _id: "$priority", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, priority: "$_id", count: 1 } },
    ]).allowDiskUse(true),
    Ticket.aggregate([
      { $match: createdFilter },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, category: "$_id", count: 1 } },
    ]).allowDiskUse(true),
    Ticket.aggregate(teamWorkloadPipeline(filters)).allowDiskUse(true),
    Ticket.aggregate(agentWorkloadPipeline(filters)).allowDiskUse(true),
    Feedback.aggregate(satisfactionPipeline(filters, period)).allowDiskUse(true),
    Ticket.aggregate(incidentTrendPipeline(filters, period)).allowDiskUse(true),
    Asset.aggregate(assetSummaryPipeline(filters)).allowDiskUse(true),
    Ticket.countDocuments(createdFilter),
    Ticket.countDocuments(activeFilter),
    Ticket.countDocuments(andFilters(activeFilter, { assignedTo: null })),
    Team.find().select("_id name").sort({ name: 1 }),
    User.find({ role: { $in: ["AGENT", "ADMIN"] } }).select("_id name role").sort({ name: 1 }),
  ]);

  const resolutionData = resolutionFacets[0] || { summary: [], trend: [], byPriority: [] };
  const resolutionSummary = resolutionData.summary[0] || null;
  const slaByPriority = slaRowsRaw.map(formatSlaRow);
  const slaOverall = sumSlaRows(slaRowsRaw);
  const satisfaction = satisfactionFacets[0] || { summary: [], distribution: [], trend: [] };
  const satisfactionSummary = satisfaction.summary[0] || null;
  const assetInventory = assetFacets[0] || { summary: [], byType: [], byStatus: [] };
  const assetsTracked = assetInventory.summary[0]?.total || 0;

  return sendSuccess(res, {
    filters: {
      from: filters.from || null,
      to: filters.to || null,
      period,
      category: filters.category || null,
      priority: filters.priority || null,
      status: filters.status || null,
      type: filters.type || null,
      teamId: filters.teamId?.toString() || null,
      agentId: filters.agentId?.toString() || null,
      assetType: filters.assetType || null,
      assetStatus: filters.assetStatus || null,
    },
    summary: {
      ticketsCreated,
      ticketsResolved: resolutionSummary?.count || 0,
      activeTickets,
      unassignedActiveTickets,
      averageResolutionHours: roundHours(resolutionSummary?.averageMs),
      slaComplianceRate: slaOverall.compliance,
      slaMeasuredOutcomes: slaOverall.measured,
      satisfactionResponses: satisfactionSummary?.count || 0,
      averageSatisfaction: satisfactionSummary
        ? Number(satisfactionSummary.averageRating.toFixed(2))
        : null,
      assetsTracked,
    },
    ticketVolume,
    resolutionPerformance: {
      summary: {
        count: resolutionSummary?.count || 0,
        averageHours: roundHours(resolutionSummary?.averageMs),
      },
      trend: resolutionData.trend.map((row) => ({
        period: row._id,
        count: row.count,
        averageHours: roundHours(row.averageMs),
      })),
      byPriority: resolutionData.byPriority.map((row) => ({
        priority: row._id,
        count: row.count,
        averageHours: roundHours(row.averageMs),
      })),
    },
    slaCompliance: {
      summary: slaOverall,
      byPriority: slaByPriority,
    },
    priorityDistribution: priorityRows,
    categoryDistribution: categoryRows,
    teamWorkload,
    agentWorkload,
    customerSatisfaction: {
      summary: {
        count: satisfactionSummary?.count || 0,
        averageRating: satisfactionSummary
          ? Number(satisfactionSummary.averageRating.toFixed(2))
          : null,
      },
      distribution: satisfaction.distribution.map((row) => ({ rating: row._id, count: row.count })),
      trend: satisfaction.trend.map((row) => ({
        period: row._id,
        count: row.count,
        averageRating: Number(row.averageRating.toFixed(2)),
      })),
    },
    incidentTrends,
    assetInventory: {
      total: assetsTracked,
      byType: assetInventory.byType.map((row) => ({ assetType: row._id, count: row.count })),
      byStatus: assetInventory.byStatus.map((row) => ({ status: row._id, count: row.count })),
    },
    options: {
      teams: teams.map((team) => ({ _id: team._id, name: team.name })),
      agents: agents.map((agent) => ({ _id: agent._id, name: agent.name, role: agent.role })),
      categories,
      priorities,
      statuses,
      ticketTypes,
      assetTypes,
      assetStatuses,
    },
  });
}

function assetExportPipeline(filters) {
  return [
    { $match: assetFilter(filters) },
    { $lookup: { from: "users", localField: "assignedUser", foreignField: "_id", as: "assignee" } },
    { $unwind: { path: "$assignee", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        assetTag: 1,
        name: 1,
        assetType: 1,
        category: 1,
        serialNumber: 1,
        manufacturer: 1,
        model: 1,
        status: 1,
        assignedUser: "$assignee.name",
        purchaseDate: 1,
        warrantyExpiration: 1,
        createdAt: 1,
      },
    },
    { $sort: { assetTag: 1 } },
  ];
}

function satisfactionExportPipeline(filters) {
  return [
    ...feedbackStages(filters),
    { $lookup: { from: "users", localField: "submittedBy", foreignField: "_id", as: "submitter" } },
    { $lookup: { from: "users", localField: "agent", foreignField: "_id", as: "assignedAgent" } },
    {
      $project: {
        _id: 0,
        submittedAt: 1,
        ticketNumber: "$ticketRecord.ticketNumber",
        ticketTitle: "$ticketRecord.title",
        submittedBy: { $ifNull: [{ $arrayElemAt: ["$submitter.name", 0] }, "Unknown"] },
        assignedAgent: { $ifNull: [{ $arrayElemAt: ["$assignedAgent.name", 0] }, "Unassigned"] },
        rating: 1,
        comment: 1,
      },
    },
    { $sort: { submittedAt: -1 } },
  ];
}

function csvConfiguration(report, filters, period) {
  switch (report) {
    case "ticket-volume":
      return {
        headers: ["Period (UTC)", "Tickets created"],
        pipeline: ticketVolumePipeline(filters, period),
        fields: ["period", "count"],
      };
    case "resolution-performance":
      return {
        headers: ["Resolution period (UTC)", "Tickets resolved", "Average resolution hours"],
        pipeline: resolutionTrendPipeline(filters, period),
        fields: ["period", "count", "averageHours"],
        transform: (row) => ({ ...row, averageHours: roundHours(row.averageMs) }),
      };
    case "sla-compliance":
      return {
        headers: [
          "Priority",
          "Response measured",
          "Response met",
          "Response breached",
          "Response compliance (%)",
          "Resolution measured",
          "Resolution met",
          "Resolution breached",
          "Resolution compliance (%)",
          "Overall compliance (%)",
        ],
        pipeline: slaPipeline(filters),
        fields: [
          "priority",
          "responseMeasured",
          "responseMet",
          "responseBreached",
          "responseCompliance",
          "resolutionMeasured",
          "resolutionMet",
          "resolutionBreached",
          "resolutionCompliance",
          "compliance",
        ],
        transform: formatSlaRow,
      };
    case "priority-distribution":
      return {
        headers: ["Priority", "Tickets"],
        pipeline: [
          { $match: ticketCreatedFilter(filters) },
          { $group: { _id: "$priority", count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, priority: "$_id", count: 1 } },
        ],
        fields: ["priority", "count"],
      };
    case "category-distribution":
      return {
        headers: ["Category", "Tickets"],
        pipeline: [
          { $match: ticketCreatedFilter(filters) },
          { $group: { _id: "$category", count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, category: "$_id", count: 1 } },
        ],
        fields: ["category", "count"],
      };
    case "team-workload":
      return {
        headers: ["Team", "Active tickets", "Open", "In progress", "Critical active", "SLA breached active"],
        pipeline: teamWorkloadPipeline(filters),
        fields: ["teamName", "activeTickets", "open", "inProgress", "criticalActive", "slaBreachedActive"],
      };
    case "agent-workload":
      return {
        headers: ["Agent", "Role", "Active tickets", "Open", "In progress", "Critical active", "SLA breached active"],
        pipeline: agentWorkloadPipeline(filters),
        fields: ["agentName", "role", "activeTickets", "open", "inProgress", "criticalActive", "slaBreachedActive"],
      };
    case "customer-satisfaction":
      return {
        headers: ["Submitted at", "Ticket number", "Ticket title", "Submitted by", "Assigned agent", "Rating", "Comment"],
        pipeline: satisfactionExportPipeline(filters),
        fields: ["submittedAt", "ticketNumber", "ticketTitle", "submittedBy", "assignedAgent", "rating", "comment"],
      };
    case "incident-trends":
      return {
        headers: ["Period (UTC)", "Incidents created", "Major incidents"],
        pipeline: incidentTrendPipeline(filters, period),
        fields: ["period", "incidents", "majorIncidents"],
      };
    case "asset-inventory":
      return {
        headers: [
          "Asset tag",
          "Name",
          "Type",
          "Category",
          "Serial number",
          "Manufacturer",
          "Model",
          "Status",
          "Assigned user",
          "Purchase date",
          "Warranty expiration",
          "Record created at",
        ],
        pipeline: assetExportPipeline(filters),
        fields: [
          "assetTag",
          "name",
          "assetType",
          "category",
          "serialNumber",
          "manufacturer",
          "model",
          "status",
          "assignedUser",
          "purchaseDate",
          "warrantyExpiration",
          "createdAt",
        ],
      };
    default:
      throw httpError("Unknown report type", 422);
  }
}

function csvCell(value) {
  let text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (
    typeof value === "string" &&
    /^[\s\u0000-\u001f\u007f-\u009f\ufeff]*[=+\-@]/u.test(value)
  ) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function csvLine(values) {
  return `${values.map(csvCell).join(",")}\r\n`;
}

async function exportReport(req, res, next) {
  let reportCursor;
  try {
    const filters = parseFilters(req.query);
    const report = req.query.report;
    if (!reportTypes.includes(report)) throw httpError("Unknown report type", 422);
    const configuration = csvConfiguration(report, filters, periodFor(filters));
    const aggregate =
      report === "customer-satisfaction"
        ? Feedback.aggregate(configuration.pipeline)
        : report === "asset-inventory"
          ? Asset.aggregate(configuration.pipeline)
          : Ticket.aggregate(configuration.pipeline);
    reportCursor = aggregate.allowDiskUse(true).cursor({ batchSize: 500 });
    const first = await reportCursor.next();
    const rangeLabel = `${filters.from ? filters.from.slice(0, 10) : "all"}-${filters.to ? filters.to.slice(0, 10) : "all"}`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="fixtrack-${report}-${rangeLabel}.csv"`);
    res.setHeader("Cache-Control", "no-store");

    async function* csvStream() {
      try {
        yield csvLine(configuration.headers);
        let row = first;
        while (row) {
          const transformed = configuration.transform ? configuration.transform(row) : row;
          yield csvLine(configuration.fields.map((field) => transformed[field]));
          row = await reportCursor.next();
        }
      } finally {
        await reportCursor.close();
      }
    }

    try {
      await pipeline(Readable.from(csvStream()), res);
    } catch (error) {
      if (!res.headersSent) return next(error);
      console.error("Report CSV stream failed", error);
    }
  } catch (error) {
    if (reportCursor) {
      try {
        await reportCursor.close();
      } catch (closeError) {
        console.error("Could not close report cursor after export failure", closeError);
      }
    }
    return next(error);
  }
}

module.exports = { getReports, exportReport, reportTypes };
