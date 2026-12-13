const mongoose = require("mongoose");
const { categories } = require("./Ticket");

const ticketFieldSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      match: /^[a-z][a-zA-Z0-9_]{0,39}$/,
    },
    label: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    type: { type: String, enum: ["text", "number", "dropdown", "date", "boolean"], required: true },
    required: { type: Boolean, default: false },
    options: { type: [{ type: String, trim: true, maxlength: 100 }], default: [] },
  },
  { _id: false },
);

const ticketFieldConfigSchema = new mongoose.Schema(
  {
    category: { type: String, enum: categories, required: true, unique: true, index: true },
    fields: {
      type: [ticketFieldSchema],
      default: [],
      validate: {
        validator(fields) {
          const keys = fields.map((field) => field.key);
          return fields.length <= 30 && new Set(keys).size === keys.length;
        },
        message: "Field keys must be unique and each category may define at most 30 fields",
      },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

ticketFieldConfigSchema.pre("validate", function validateFieldDefinitions() {
  const keys = new Set();
  for (const [index, field] of this.fields.entries()) {
    if (keys.has(field.key)) {
      this.invalidate(`fields.${index}.key`, "Field keys must be unique within a category");
    }
    keys.add(field.key);
    if (field.type === "dropdown") {
      if (!field.options.length || new Set(field.options).size !== field.options.length) {
        this.invalidate(`fields.${index}.options`, "Dropdown fields need unique options");
      }
    } else if (field.options.length) {
      this.invalidate(`fields.${index}.options`, "Only dropdown fields may define options");
    }
  }
});

module.exports = mongoose.model("TicketFieldConfig", ticketFieldConfigSchema);
