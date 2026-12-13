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
    knowledgeArticles: [{ type: mongoose.Schema.Types.ObjectId, ref: "KnowledgeArticle" }],
    asset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset", default: null, index: true },
    serviceCategory: { type: String, trim: true, maxlength: 80, default: "" },
    customFields: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
    approvalStatus: { type: String, enum: approvalStatuses, default: "Not Required", index: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    approvalNote: { type: String, trim: true, maxlength: 500, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null, index: true },
    followers: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [], select: false },
    resolutionDetails: { type: String, trim: true, maxlength: 3000, default: "" },
    resolvedAt: { type: Date, default: null },
    firstResponseAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    sla: {
      policy: { type: mongoose.Schema.Types.ObjectId, ref: "SLAPolicy", default: null },
      policyName: { type: String, trim: true, default: "" },
      firstResponseMinutes: { type: Number, default: null },
      resolutionMinutes: { type: Number, default: null },
      warningThresholdPercent: { type: Number, default: 75 },
      businessHoursEnabled: { type: Boolean, default: false },
      timezone: { type: String, default: "UTC" },
      responseDueAt: { type: Date, default: null, index: true },
      resolutionDueAt: { type: Date, default: null, index: true },
      responseMet: { type: Boolean, default: null },
      resolutionMet: { type: Boolean, default: null },
      responseBreached: { type: Boolean, default: false, index: true },
      responseBreachedAt: { type: Date, default: null },
      resolutionBreached: { type: Boolean, default: false, index: true },
      resolutionBreachedAt: { type: Date, default: null },
      responseWarningSentAt: { type: Date, default: null },
      resolutionWarningSentAt: { type: Date, default: null },
      isPaused: { type: Boolean, default: false, index: true },
      pauseReason: { type: String, trim: true, maxlength: 300, default: "" },
      pausedAt: { type: Date, default: null },
      pauseHistory: [
        {
          pausedAt: { type: Date, required: true },
          resumedAt: { type: Date, default: null },
          reason: { type: String, trim: true, maxlength: 200, default: "" },
        },
      ],
      lastEvaluatedAt: { type: Date, default: null },
    },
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
ticketSchema.index({ team: 1, status: 1, createdAt: -1 });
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
