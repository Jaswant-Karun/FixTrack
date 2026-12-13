const mongoose = require("mongoose");

const assetTypes = [
  "Laptop",
  "Desktop",
  "Monitor",
  "Printer",
  "Network device",
  "Software license",
  "Other",
];
const assetStatuses = ["Available", "Assigned", "In Maintenance", "Retired", "Lost"];

const assetSchema = new mongoose.Schema(
  {
    assetTag: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 40,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    assetType: { type: String, enum: assetTypes, required: true, index: true },
    category: { type: String, required: true, trim: true, minlength: 2, maxlength: 80, index: true },
    serialNumber: { type: String, trim: true, maxlength: 100, default: "" },
    manufacturer: { type: String, trim: true, maxlength: 100, default: "" },
    model: { type: String, trim: true, maxlength: 100, default: "" },
    purchaseDate: { type: Date, default: null },
    warrantyExpiration: { type: Date, default: null, index: true },
    assignedUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    status: { type: String, enum: assetStatuses, default: "Available", index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

assetSchema.index({ status: 1, assetType: 1, updatedAt: -1 });
assetSchema.index({ assignedUser: 1, status: 1 });

module.exports = {
  Asset: mongoose.model("Asset", assetSchema),
  assetTypes,
  assetStatuses,
};
