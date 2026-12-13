const TicketFieldConfig = require("../models/TicketFieldConfig");
const { categories } = require("../models/Ticket");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");
const { normalizeFieldDefinitions } = require("../services/ticketFieldService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function getFields(req, res) {
  const config = await TicketFieldConfig.findOne({ category: req.query.category }).lean();
  return sendSuccess(res, { category: req.query.category, fields: config?.fields || [] });
}

async function updateFields(req, res) {
  const { category } = req.params;
  if (!categories.includes(category)) throw httpError("Ticket category is invalid", 422);
  const fields = normalizeFieldDefinitions(req.body.fields);
  const existing = await TicketFieldConfig.findOne({ category });
  const before = existing ? { fields: existing.fields.map((field) => field.toObject()) } : null;

  const config = existing || new TicketFieldConfig({ category, createdBy: req.user._id });
  config.fields = fields;
  config.updatedBy = req.user._id;
  await config.save();

  await recordAudit({
    actor: req.user,
    action: "ticket_field_config.updated",
    resourceType: "ticket_field_config",
    resourceId: config._id,
    before,
    after: { category, fields: config.fields.map((field) => field.toObject()) },
  });
  return sendSuccess(res, { category, fields: config.fields }, existing ? 200 : 201);
}

module.exports = { getFields, updateFields };
