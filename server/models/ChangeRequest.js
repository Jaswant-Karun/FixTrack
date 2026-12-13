const crypto = require("crypto");
const mongoose = require("mongoose");

const changeTypes = ["Standard", "Normal", "Emergency"];
const approvalStatuses = ["Pending", "Approved", "Rejected"];
const changeStatuses = [
  "Submitted",
  "Under Review",
  "Approved",
  "Rejected",
  "Scheduled",
  "Implementing",
  "Post-Implementation Review",
  "Successful",
  "Failed",
];
const implementationResults = ["Successful", "Failed"];

const changeRequestSchema = new mongoose.Schema(
  {
    changeNumber: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: changeTypes, required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    businessJustification: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    riskAssessment: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    impactAssessment: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    plannedStart: { type: Date, required: true, index: true },
    plannedEnd: { type: Date, required: true },
    rollbackPlan: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    approvalStatus: { type: String, enum: approvalStatuses, default: "Pending", index: true },
    status: { type: String, enum: changeStatuses, default: "Submitted", index: true },
    reviewNotes: { type: String, trim: true, maxlength: 3000, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    approvalNotes: { type: String, trim: true, maxlength: 1500, default: "" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    rejectedAt: { type: Date, default: null },
    implementationStartedAt: { type: Date, default: null },
    implementationBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    implementationResult: { type: String, enum: implementationResults, default: null },
    implementationDetails: { type: String, trim: true, maxlength: 3000, default: "" },
    implementedAt: { type: Date, default: null },
    postImplementationReview: { type: String, trim: true, maxlength: 3000, default: "" },
    postImplementationReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    postImplementationReviewedAt: { type: Date, default: null },
    linkedIncidents: [{ type: mongoose.Schema.Types.ObjectId, ref: "Ticket" }],
    linkedProblems: [{ type: mongoose.Schema.Types.ObjectId, ref: "Problem" }],
  },
  { timestamps: true },
);

changeRequestSchema.pre("validate", function generateChangeNumber() {
  if (!this.changeNumber) {
    this.changeNumber = `CHG-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  }
});

changeRequestSchema.index({ status: 1, updatedAt: -1 });
changeRequestSchema.index({ type: 1, approvalStatus: 1, createdAt: -1 });
changeRequestSchema.index({ owner: 1, status: 1, plannedStart: 1 });
changeRequestSchema.index({ requestedBy: 1, createdAt: -1 });
changeRequestSchema.index({ linkedIncidents: 1 });
changeRequestSchema.index({ linkedProblems: 1 });
changeRequestSchema.index({ title: "text", description: "text", changeNumber: "text" });

module.exports = {
  ChangeRequest: mongoose.model("ChangeRequest", changeRequestSchema),
  changeTypes,
  approvalStatuses,
  changeStatuses,
  implementationResults,
};
