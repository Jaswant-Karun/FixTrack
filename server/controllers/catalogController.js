const mongoose = require("mongoose");
const { CatalogItem } = require("../models/CatalogItem");
const { Ticket } = require("../models/Ticket");
const User = require("../models/User");
const { notifyUsers } = require("../services/notificationService");
const { sendSuccess, recordActivity } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");
const { severityFromPriority } = require("../services/incidentService");
const { ensureDefaultCatalog, validateAndSanitizeCustomFields } = require("../services/catalogService");
const { getPolicyMap, getPolicyForPriority, attachSlaSnapshot, applyTicketSlaSync } = require("../services/slaService");
const {
  processTicketCreatedEvent,
  processTicketChangeEvents,
} = require("../services/automationService");

const httpError = (message, statusCode, details) =>
  Object.assign(new Error(message), { statusCode, ...(details ? { details } : {}) });

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function slugify(value) {
  return `${value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")}-${Date.now().toString(36)}`;
}

async function notifyAdmins({ title, message, ticketId, eventKey, type = "approval_required" }) {
  const admins = await User.find({ role: "ADMIN" }).select("_id");
  if (!admins.length) return;
  await notifyUsers({
    recipients: admins.map((admin) => admin._id),
    type,
    title,
    message,
    ticketId,
    eventKey,
  });
}

async function listCatalog(req, res) {
  await ensureDefaultCatalog();
  const filter = {};
  if (!(req.user.role === "ADMIN" && req.query.includeInactive === "true")) {
    filter.isActive = true;
  }
  if (req.query.category) {
    filter.category = req.query.category;
  }
  if (req.query.approvalRequired === "true" || req.query.approvalRequired === "false") {
    filter.approvalRequired = req.query.approvalRequired === "true";
  }
  if (req.query.search?.trim()) {
    const regex = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ title: regex }, { description: regex }, { category: regex }];
  }
  const items = await CatalogItem.find(filter).sort({ approvalRequired: -1, category: 1, title: 1 });
  return sendSuccess(res, { items });
}

async function getCatalogItem(req, res) {
  await ensureDefaultCatalog();
  const { id } = req.params;
  const item = mongoose.isValidObjectId(id)
    ? await CatalogItem.findById(id)
    : await CatalogItem.findOne({ slug: id.toLowerCase() });
  if (!item || (!item.isActive && req.user.role !== "ADMIN")) {
    throw httpError("Service catalog item not found", 404);
  }
  return sendSuccess(res, { item });
}

async function createCatalogItem(req, res) {
  const item = await CatalogItem.create({
    slug: req.body.slug || slugify(req.body.title),
    title: req.body.title,
    description: req.body.description,
    category: req.body.category,
    ticketCategory: req.body.ticketCategory || "Other",
    defaultPriority: req.body.defaultPriority || "Medium",
    approvalRequired: Boolean(req.body.approvalRequired),
    estimatedFulfillment: req.body.estimatedFulfillment || "1–2 business days",
    formFields: Array.isArray(req.body.formFields) ? req.body.formFields : [],
    isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
    createdBy: req.user._id,
  });
  return sendSuccess(res, { item }, 201);
}

async function updateCatalogItem(req, res) {
  const item = await CatalogItem.findById(req.params.id);
  if (!item) throw httpError("Service catalog item not found", 404);
  const editable = [
    "title",
    "description",
    "category",
    "ticketCategory",
    "defaultPriority",
    "approvalRequired",
    "estimatedFulfillment",
    "formFields",
    "isActive",
  ];
  for (const field of editable) {
    if (req.body[field] !== undefined) item[field] = req.body[field];
  }
  await item.save();
  return sendSuccess(res, { item });
}

async function submitServiceRequest(req, res) {
  await ensureDefaultCatalog();
  const { id } = req.params;
  const item = mongoose.isValidObjectId(id)
    ? await CatalogItem.findById(id)
    : await CatalogItem.findOne({ slug: id.toLowerCase() });
  if (!item || !item.isActive) {
    throw httpError("Service catalog item not found", 404);
  }

  const { sanitized, errors } = validateAndSanitizeCustomFields(item, req.body.customFields);
  if (errors.length) {
    throw httpError("Please complete all required request fields", 422, errors);
  }

  const priority = item.defaultPriority || "Medium";
  const approvalStatus = item.approvalRequired ? "Pending Approval" : "Not Required";
  const ticket = await Ticket.create({
    type: "Service Request",
    title: req.body.title?.trim() || item.title,
    description: req.body.description?.trim() || item.description,
    category: item.ticketCategory,
    serviceCategory: item.category,
    catalogItem: item._id,
    customFields: sanitized,
    priority,
    severity: severityFromPriority(priority),
    approvalStatus,
    createdBy: req.user._id,
  });

  await applyTicketSlaSync(ticket);
  await recordAudit({
    actor: req.user,
    action: "ticket.created",
    resourceType: "ticket",
    resourceId: ticket._id,
    after: {
      ticketNumber: ticket.ticketNumber,
      title: ticket.title,
      description: ticket.description,
      category: ticket.category,
      priority: ticket.priority,
      severity: ticket.severity,
      status: ticket.status,
      approvalStatus: ticket.approvalStatus,
      catalogItem: ticket.catalogItem.toString(),
    },
  });
  const serviceActivity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: "service_requested",
    newValue: `${ticket.ticketNumber} · ${item.title}`,
  });
  await processTicketCreatedEvent(ticket, `ticket-created:${serviceActivity._id}`);
  if (item.approvalRequired) {
    await applyTicketSlaSync(ticket);
  await recordActivity({
      ticket: ticket._id,
      performedBy: req.user._id,
      action: "approval_requested",
      newValue: "Pending Approval",
    });
    await notifyAdmins({
      type: "approval_required",
      title: `Approval needed: ${ticket.ticketNumber}`,
      message: `${req.user.name} requested "${item.title}" (${item.category}).`,
      ticketId: ticket._id,
      eventKey: `approval-required:${ticket._id}`,
    });
  }

  await ticket.populate("createdBy", "name email role");
  await ticket.populate("catalogItem", "title category approvalRequired estimatedFulfillment");
  const policy = await getPolicyForPriority(ticket.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(ticket, policy) }, 201);
}

async function listServiceRequests(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filter = { type: "Service Request" };
  if (req.user.role !== "ADMIN") {
    filter.createdBy = req.user._id;
  }
  if (req.query.approvalStatus) filter.approvalStatus = req.query.approvalStatus;
  if (req.query.serviceCategory) filter.serviceCategory = req.query.serviceCategory;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search?.trim()) {
    const regex = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ title: regex }, { description: regex }, { ticketNumber: regex }];
  }

  const [tickets, total, policyMap] = await Promise.all([
    Ticket.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("createdBy", "name email")
      .populate("assignedTo", "name email")
      .populate("catalogItem", "title category approvalRequired"),
    Ticket.countDocuments(filter),
    getPolicyMap(),
  ]);

  return sendSuccess(res, { tickets: tickets.map((t) => attachSlaSnapshot(t, policyMap)) }, 200, {
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
  });
}

async function decideServiceApproval(req, res) {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) throw httpError("Service request not found", 404);
  if (ticket.type !== "Service Request") {
    throw httpError("Approval applies only to service requests", 409);
  }
  if (ticket.approvalStatus !== "Pending Approval") {
    throw httpError("This service request is not pending approval", 409);
  }

  const { decision, note = "" } = req.body;
  if (decision === "Rejected" && !note.trim()) {
    throw httpError("Provide a reason when rejecting a service request", 422);
  }

  const beforeAudit = { status: ticket.status, approvalStatus: ticket.approvalStatus };
  const previousStatus = ticket.status;
  ticket.approvalStatus = decision;
  ticket.approvedBy = req.user._id;
  ticket.approvedAt = new Date();
  ticket.approvalNote = note.trim();

  if (decision === "Approved" && ticket.status === "Open") {
    ticket.status = "In Progress";
  } else if (decision === "Rejected") {
    ticket.status = "Closed";
    ticket.closedAt = new Date();
    ticket.resolutionDetails = `Request rejected: ${note.trim()}`;
  }

  await applyTicketSlaSync(ticket, {
    actor: req.user,
    recordFirstResponse: true,
    resume: decision === "Approved",
  });
  await applyTicketSlaSync(ticket);
  await recordAudit({
    actor: req.user,
    action: `ticket.request_${decision.toLowerCase()}`,
    resourceType: "ticket",
    resourceId: ticket._id,
    before: beforeAudit,
    after: { status: ticket.status, approvalStatus: ticket.approvalStatus },
  });
  const approvalActivity = await recordActivity({
    ticket: ticket._id,
    performedBy: req.user._id,
    action: decision === "Approved" ? "approved" : "rejected",
    previousValue: "Pending Approval",
    newValue: note.trim() ? `${decision} · ${note.trim()}` : decision,
  });
  await processTicketChangeEvents(
    ticket,
    { priority: ticket.priority, status: previousStatus, category: ticket.category },
    `service-approval:${approvalActivity._id}`,
  );
  const notificationNote = note.trim().length > 160 ? `${note.trim().slice(0, 157)}...` : note.trim();
  if (ticket.status !== previousStatus) {
    await notifyUsers({
      recipients: [ticket.createdBy, ticket.assignedTo],
      type: "ticket_status_changed",
      title: `${ticket.ticketNumber} status changed`,
      message: `Status changed from ${previousStatus} to ${ticket.status}.`,
      ticketId: ticket._id,
      eventKey: `ticket-status:${approvalActivity._id}`,
      excludeUserId: req.user._id,
    });
  }

  await notifyUsers({
    recipients: [ticket.createdBy],
    type: decision === "Approved" ? "request_approved" : "request_rejected",
    title: `${ticket.ticketNumber} ${decision.toLowerCase()}`,
    message: notificationNote
      ? `Your service request "${ticket.title}" was ${decision.toLowerCase()}: ${notificationNote}`
      : `Your service request "${ticket.title}" was ${decision.toLowerCase()}.`,
    ticketId: ticket._id,
    eventKey: `request-decision:${approvalActivity._id}`,
  });

  const populated = await Ticket.findById(ticket._id)
    .populate("createdBy", "name email role")
    .populate("assignedTo", "name email role")
    .populate("approvedBy", "name email")
    .populate("catalogItem", "title category approvalRequired estimatedFulfillment");

  const policy = await getPolicyForPriority(populated.priority);
  return sendSuccess(res, { ticket: attachSlaSnapshot(populated, policy) });
}

module.exports = {
  listCatalog,
  getCatalogItem,
  createCatalogItem,
  updateCatalogItem,
  submitServiceRequest,
  listServiceRequests,
  decideServiceApproval,
};
