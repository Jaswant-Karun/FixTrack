const AuditLog = require("../models/AuditLog");

async function recordAudit({
  actor = null,
  action,
  resourceType,
  resourceId = "",
  before = null,
  after = null,
}) {
  return AuditLog.create({
    actor: actor?._id || actor,
    action,
    resourceType,
    resourceId: resourceId?.toString() || "",
    before,
    after,
  });
}

module.exports = { recordAudit };
