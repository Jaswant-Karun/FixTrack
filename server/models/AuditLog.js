const mongoose = require("mongoose");

const resourceTypes = [
  "authentication",
  "ticket",
  "user",
  "sla_policy",
  "automation_rule",
  "change_request",
  "asset",
  "duplicate_suggestion",
  "ticket_field_config",
];

const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    action: { type: String, required: true, trim: true, maxlength: 100, index: true },
    resourceType: { type: String, required: true, enum: resourceTypes, index: true },
    resourceId: { type: String, trim: true, default: "", maxlength: 120 },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1, _id: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });

auditLogSchema.pre("save", function rejectAuditLogUpdates() {
  if (!this.isNew) throw new Error("Audit logs are append-only");
});

function rejectAuditLogMutation() {
  throw new Error("Audit logs are append-only");
}

for (const operation of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteMany",
  "findOneAndDelete",
]) {
  auditLogSchema.pre(operation, rejectAuditLogMutation);
}
auditLogSchema.pre("deleteOne", { document: false, query: true }, rejectAuditLogMutation);
auditLogSchema.pre("deleteOne", { document: true, query: false }, rejectAuditLogMutation);
auditLogSchema.pre("bulkWrite", rejectAuditLogMutation);

module.exports = mongoose.model("AuditLog", auditLogSchema);
