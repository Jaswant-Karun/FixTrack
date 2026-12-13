const mongoose = require("mongoose");
const { categories } = require("./Ticket");

const assignmentStrategies = ["least_loaded", "round_robin", "category_specialist"];

const teamSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    categories: {
      type: [{ type: String, enum: categories }],
      default: [],
    },
    leader: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    members: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    assignmentStrategy: {
      type: String,
      enum: assignmentStrategies,
      default: "least_loaded",
    },
    lastAssignedMember: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

teamSchema.index({ members: 1 });
teamSchema.index({ categories: 1, isActive: 1 });

module.exports = {
  Team: mongoose.model("Team", teamSchema),
  assignmentStrategies,
};
