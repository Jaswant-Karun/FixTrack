const mongoose = require("mongoose");
const { categories, priorities, statuses, ticketTypes, severities } = require("./Ticket");

const savedFiltersSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ticketTypes },
    status: { type: String, enum: statuses },
    category: { type: String, enum: categories },
    priority: { type: String, enum: priorities },
    severity: { type: String, enum: severities },
    isMajorIncident: { type: Boolean },
    escalationLevel: { type: Number, min: 0, max: 3 },
    assignedTo: { type: String, maxlength: 30 },
    team: { type: String, maxlength: 30 },
    createdFrom: { type: String, maxlength: 40 },
    createdTo: { type: String, maxlength: 40 },
    search: { type: String, trim: true, maxlength: 120 },
    sortBy: {
      type: String,
      enum: ["createdAt", "updatedAt", "ticketNumber", "title", "priority", "severity", "status"],
    },
    order: { type: String, enum: ["asc", "desc"] },
    limit: { type: Number, min: 1, max: 100 },
  },
  { _id: false, strict: "throw" },
);

const savedTicketViewSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    nameKey: { type: String, required: true, trim: true, lowercase: true },
    filters: { type: savedFiltersSchema, required: true, default: () => ({}) },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

savedTicketViewSchema.index({ owner: 1, nameKey: 1 }, { unique: true });
savedTicketViewSchema.index(
  { owner: 1 },
  { unique: true, partialFilterExpression: { isDefault: true } },
);
savedTicketViewSchema.index({ owner: 1, isDefault: -1, updatedAt: -1 });

module.exports = mongoose.model("SavedTicketView", savedTicketViewSchema);
