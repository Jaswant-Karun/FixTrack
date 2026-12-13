const mongoose = require("mongoose");

const assetHistorySchema = new mongoose.Schema(
  {
    asset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset", required: true, index: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: {
      type: String,
      enum: ["created", "updated", "assigned", "unassigned", "maintenance_logged"],
      required: true,
    },
    details: { type: String, trim: true, maxlength: 2000, default: "" },
    changes: [
      {
        field: { type: String, required: true, maxlength: 80 },
        from: { type: String, maxlength: 300, default: "" },
        to: { type: String, maxlength: 300, default: "" },
      },
    ],
    maintenanceType: { type: String, trim: true, maxlength: 120, default: "" },
    maintenanceDate: { type: Date, default: null },
  },
  { timestamps: true },
);

assetHistorySchema.index({ asset: 1, createdAt: -1 });

module.exports = mongoose.model("AssetHistory", assetHistorySchema);
