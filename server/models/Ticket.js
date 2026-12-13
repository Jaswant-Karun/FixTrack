const mongoose = require("mongoose");
const crypto = require("crypto");

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];
const statuses = ["Open", "In Progress", "Resolved", "Closed", "Cancelled"];

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    category: { type: String, enum: categories, required: true },
    priority: { type: String, enum: priorities, default: "Medium" },
    status: { type: String, enum: statuses, default: "Open" },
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
ticketSchema.index({ title: "text", description: "text", ticketNumber: "text" });

module.exports = {
  Ticket: mongoose.model("Ticket", ticketSchema),
  categories,
  priorities,
  statuses,
};
