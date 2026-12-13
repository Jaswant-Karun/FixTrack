const mongoose = require("mongoose");

const serviceCategories = [
  "Hardware",
  "Software installation",
  "Account access",
  "Network access",
  "Email services",
  "Equipment replacement",
  "General IT support",
];

const formFieldSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: ["text", "textarea", "select", "number", "date"], default: "text" },
    required: { type: Boolean, default: false },
    placeholder: { type: String, trim: true, maxlength: 140, default: "" },
    options: [{ type: String, trim: true, maxlength: 80 }],
  },
  { _id: false },
);

const catalogItemSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    category: { type: String, enum: serviceCategories, required: true, index: true },
    ticketCategory: {
      type: String,
      enum: ["Hardware", "Software", "Network", "Account Access", "Other"],
      required: true,
    },
    defaultPriority: { type: String, enum: ["Low", "Medium", "High", "Critical"], default: "Medium" },
    approvalRequired: { type: Boolean, default: false, index: true },
    estimatedFulfillment: { type: String, trim: true, maxlength: 80, default: "1–2 business days" },
    formFields: { type: [formFieldSchema], default: [] },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

catalogItemSchema.index({ title: "text", description: "text", category: "text" });

module.exports = {
  CatalogItem: mongoose.model("CatalogItem", catalogItemSchema),
  serviceCategories,
};
