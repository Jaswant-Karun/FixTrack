const mongoose = require("mongoose");
const crypto = require("crypto");

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];
const statuses = ["Open", "In Progress", "Resolved", "Closed", "Cancelled"];
const ticketTypes = ["Incident", "Service Request"];
const severities = ["SEV-1", "SEV-2", "SEV-3", "SEV-4"];
const impactLevels = ["Low", "Medium", "High", "Critical"];
const urgencyLevels = ["Low", "Medium", "High", "Critical"];
const approvalStatuses = ["Not Required", "Pending Approval", "Approved", "Rejected"];

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ticketTypes, default: "Incident" },
    title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    category: { type: String, enum: categories, required: true },
    priority: { type: String, enum: priorities, default: "Medium" },
    severity: { type: String, enum: severities, default: "SEV-3", index: true },
    impact: { type: String, enum: impactLevels, default: "Medium" },
    urgency: { type: String, enum: urgencyLevels, default: "Medium" },
    status: { type: String, enum: statuses, default: "Open" },
    isMajorIncident: { type: Boolean, default: false, index: true },
    majorIncidentDeclaredAt: { type: Date, default: null },
    majorIncidentDeclaredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    escalationLevel: { type: Number, min: 0, max: 3, default: 0, index: true },
    escalatedAt: { type: Date, default: null },
    escalationReason: { type: String, trim: true, maxlength: 500, default: "" },
    reopenedCount: { type: Number, min: 0, default: 0 },
    reopenedAt: { type: Date, default: null },
    relatedIncidents: [{ type: mongoose.Schema.Types.ObjectId, ref: "Ticket" }],
    catalogItem: { type: mongoose.Schema.Types.ObjectId, ref: "CatalogItem", default: null, index: true },
    serviceCategory: { type: String, trim: true, maxlength: 80, default: "" },
    customFields: { type: Map, of: String, default: {} },
    approvalStatus: { type: String, enum: approvalStatuses, default: "Not Required", index: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    approvalNote: { type: String, trim: true, maxlength: 500, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    resolutionDetails: { type: String, trim: true, maxlength: 3000, default: "" },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

ticketSchema.pre("validate", function generateTicketNumber() {
  if (!this.ticketNumber) {
    this.ticketNumber = `FT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  }
});

ticketSchema.index({ createdAt: -1 });
ticketSchema.index({ status: 1, createdAt: -1 });
ticketSchema.index({ createdBy: 1, status: 1, updatedAt: -1 });
ticketSchema.index({ assignedTo: 1, status: 1, createdAt: -1 });
ticketSchema.index({ category: 1, priority: 1 });
ticketSchema.index({ isMajorIncident: 1, status: 1, severity: 1 });
ticketSchema.index({ title: "text", description: "text", ticketNumber: "text" });

module.exports = {
  Ticket: mongoose.model("Ticket", ticketSchema),
  categories,
  priorities,
  statuses,
  ticketTypes,
  severities,
  impactLevels,
  urgencyLevels,
  approvalStatuses,
};
