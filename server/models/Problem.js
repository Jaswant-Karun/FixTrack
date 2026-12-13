const crypto = require("crypto");
const mongoose = require("mongoose");
const { categories, priorities } = require("./Ticket");

const problemStatuses = ["Open", "Investigating", "Known Error", "Resolved", "Closed", "Cancelled"];

const problemSchema = new mongoose.Schema(
  {
    problemNumber: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    category: { type: String, enum: categories, required: true, index: true },
    priority: { type: String, enum: priorities, default: "Medium", index: true },
    status: { type: String, enum: problemStatuses, default: "Open", index: true },
    rootCause: { type: String, trim: true, maxlength: 3000, default: "" },
    workaround: { type: String, trim: true, maxlength: 3000, default: "" },
    permanentResolution: { type: String, trim: true, maxlength: 3000, default: "" },
    closureDetails: { type: String, trim: true, maxlength: 2000, default: "" },
    linkedIncidents: [{ type: mongoose.Schema.Types.ObjectId, ref: "Ticket" }],
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    closedAt: { type: Date, default: null },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

problemSchema.pre("validate", function generateProblemNumber() {
  if (!this.problemNumber) {
    this.problemNumber = `PRB-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  }
});

problemSchema.index({ status: 1, updatedAt: -1 });
problemSchema.index({ owner: 1, status: 1, updatedAt: -1 });
problemSchema.index({ category: 1, status: 1, updatedAt: -1 });
problemSchema.index({ linkedIncidents: 1 });
problemSchema.index({ title: "text", description: "text", problemNumber: "text" });

module.exports = {
  Problem: mongoose.model("Problem", problemSchema),
  problemStatuses,
};
