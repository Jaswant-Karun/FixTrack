const mongoose = require("mongoose");
const { priorities } = require("./Ticket");

function isValidTimeZone(value) {
  if (!value || typeof value !== "string") return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const slaPolicySchema = new mongoose.Schema(
  {
    priority: {
      type: String,
      enum: priorities,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    firstResponseMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 43200,
    },
    resolutionMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 129600,
    },
    warningThresholdPercent: {
      type: Number,
      min: 50,
      max: 99,
      default: 75,
    },
    businessHours: {
      enabled: { type: Boolean, default: false },
      timezone: {
        type: String,
        trim: true,
        default: "UTC",
        validate: {
          validator: isValidTimeZone,
          message: "Provide a valid IANA time zone (e.g. UTC, America/New_York, Asia/Kolkata)",
        },
      },
      workingDays: {
        type: [Number],
        default: [1, 2, 3, 4, 5],
        validate: {
          validator(days) {
            if (!Array.isArray(days) || !days.length) return false;
            return days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6);
          },
          message: "Working days must contain valid day numbers (0-6)",
        },
      },
      startHour: { type: Number, min: 0, max: 23, default: 9 },
      startMinute: { type: Number, min: 0, max: 59, default: 0 },
      endHour: { type: Number, min: 0, max: 23, default: 17 },
      endMinute: { type: Number, min: 0, max: 59, default: 0 },
    },
    escalationRules: {
      escalateOnWarning: { type: Boolean, default: false },
      escalateOnBreach: { type: Boolean, default: true },
      warningEscalationLevel: { type: Number, min: 1, max: 3, default: 1 },
      breachEscalationLevel: { type: Number, min: 1, max: 3, default: 2 },
      autoAssignAdmin: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      notifyAdmins: { type: Boolean, default: true },
      notifyAssignee: { type: Boolean, default: true },
    },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

slaPolicySchema.pre("validate", function validatePolicyTargets() {
  if (this.resolutionMinutes < this.firstResponseMinutes) {
    this.invalidate("resolutionMinutes", "Resolution target must be greater than or equal to first response target");
  }
  if (this.businessHours?.enabled) {
    const startTotal = Number(this.businessHours.startHour) * 60 + Number(this.businessHours.startMinute || 0);
    const endTotal = Number(this.businessHours.endHour) * 60 + Number(this.businessHours.endMinute || 0);
    if (endTotal <= startTotal) {
      this.invalidate("businessHours.endHour", "Business hours end time must be later than start time");
    }
  }
});

module.exports = {
  SLAPolicy: mongoose.model("SLAPolicy", slaPolicySchema),
  isValidTimeZone,
};
