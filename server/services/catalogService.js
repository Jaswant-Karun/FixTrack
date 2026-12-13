const { CatalogItem } = require("../models/CatalogItem");

const DEFAULT_CATALOG_ITEMS = [
  {
    slug: "workstation-laptop-provisioning",
    title: "New Laptop or Workstation Provisioning",
    description: "Request a standard developer or business laptop configured with corporate security policies.",
    category: "Hardware",
    ticketCategory: "Hardware",
    defaultPriority: "Medium",
    approvalRequired: true,
    estimatedFulfillment: "3–5 business days",
    formFields: [
      { name: "roleProfile", label: "Workstation profile", type: "select", required: true, options: ["Standard Business", "Engineering / High RAM", "Design / Media"] },
      { name: "deliveryLocation", label: "Office or shipping location", type: "text", required: true, placeholder: "Floor 3 Desk 12 or Remote address" },
      { name: "justification", label: "Business justification", type: "textarea", required: true, placeholder: "New hire onboarding or project requirement" },
    ],
  },
  {
    slug: "licensed-software-installation",
    title: "Licensed Software Installation",
    description: "Install approved productivity, IDE, or design software onto a managed workstation.",
    category: "Software installation",
    ticketCategory: "Software",
    defaultPriority: "Low",
    approvalRequired: false,
    estimatedFulfillment: "1 business day",
    formFields: [
      { name: "softwareName", label: "Application name & version", type: "text", required: true, placeholder: "e.g. Figma Desktop, Docker Desktop" },
      { name: "assetTag", label: "Workstation asset tag", type: "text", required: true, placeholder: "e.g. FT-LT-204" },
    ],
  },
  {
    slug: "privileged-account-access",
    title: "Elevated Account & Role Access",
    description: "Request access to internal admin consoles, production read roles, or shared team repositories.",
    category: "Account access",
    ticketCategory: "Account Access",
    defaultPriority: "High",
    approvalRequired: true,
    estimatedFulfillment: "1 business day",
    formFields: [
      { name: "targetSystem", label: "Target system or repository", type: "text", required: true, placeholder: "e.g. AWS ReadOnly, GitHub Org, Billing Portal" },
      { name: "accessLevel", label: "Requested permission level", type: "select", required: true, options: ["Read Only", "Contributor", "Administrator"] },
      { name: "duration", label: "Access duration", type: "select", required: true, options: ["Permanent", "30 Days", "90 Days"] },
    ],
  },
  {
    slug: "corporate-vpn-network-access",
    title: "Corporate VPN & Network Access",
    description: "Provision remote VPN certificates, firewall port rules, or dedicated VLAN onboarding.",
    category: "Network access",
    ticketCategory: "Network",
    defaultPriority: "Medium",
    approvalRequired: true,
    estimatedFulfillment: "Same business day",
    formFields: [
      { name: "accessType", label: "Network access type", type: "select", required: true, options: ["Remote VPN", "Office Guest Wi-Fi", "Internal VLAN / Firewall"] },
      { name: "managerName", label: "Approving manager", type: "text", required: true, placeholder: "Name of team lead or manager" },
    ],
  },
  {
    slug: "shared-mailbox-email-services",
    title: "Shared Mailbox & Email Distribution List",
    description: "Create a new team distribution group, shared support inbox, or email alias forwarding.",
    category: "Email services",
    ticketCategory: "Account Access",
    defaultPriority: "Low",
    approvalRequired: false,
    estimatedFulfillment: "1 business day",
    formFields: [
      { name: "mailboxAddress", label: "Requested email address", type: "text", required: true, placeholder: "support-team@company.com" },
      { name: "members", label: "Initial group members", type: "textarea", required: true, placeholder: "List team email addresses" },
    ],
  },
  {
    slug: "faulty-equipment-replacement",
    title: "Damaged or Faulty Equipment Replacement",
    description: "Request swap-out for failing monitors, keyboards, docking stations, or degraded batteries.",
    category: "Equipment replacement",
    ticketCategory: "Hardware",
    defaultPriority: "High",
    approvalRequired: true,
    estimatedFulfillment: "1–2 business days",
    formFields: [
      { name: "equipmentType", label: "Equipment type", type: "select", required: true, options: ["Laptop", "External Monitor", "Docking Station", "Headset / Peripheral"] },
      { name: "serialNumber", label: "Existing serial or asset number", type: "text", required: true, placeholder: "SN-..." },
    ],
  },
  {
    slug: "general-it-consultation",
    title: "General IT Support & Onboarding Assistance",
    description: "Request desk setup help, AV conference room checks, or general workplace IT guidance.",
    category: "General IT support",
    ticketCategory: "Other",
    defaultPriority: "Low",
    approvalRequired: false,
    estimatedFulfillment: "1–2 business days",
    formFields: [
      { name: "preferredDate", label: "Preferred support date", type: "date", required: false },
      { name: "notes", label: "Additional context", type: "textarea", required: false, placeholder: "Room number or setup details" },
    ],
  },
];

let seededOnce = false;

async function ensureDefaultCatalog() {
  const count = await CatalogItem.countDocuments();
  if (count > 0) {
    seededOnce = true;
    return;
  }
  await CatalogItem.bulkWrite(
    DEFAULT_CATALOG_ITEMS.map((item) => ({
      updateOne: {
        filter: { slug: item.slug },
        update: { $setOnInsert: item },
        upsert: true,
      },
    })),
  );
  seededOnce = true;
}

function validateAndSanitizeCustomFields(catalogItem, rawCustomFields = {}) {
  const sanitized = {};
  const errors = [];
  const source = rawCustomFields && typeof rawCustomFields === "object" && !Array.isArray(rawCustomFields)
    ? rawCustomFields
    : {};

  for (const field of catalogItem.formFields || []) {
    const rawValue = source[field.name];
    const stringValue = rawValue === undefined || rawValue === null ? "" : String(rawValue).trim();

    if (field.required && !stringValue) {
      errors.push({ field: `customFields.${field.name}`, message: `${field.label} is required` });
      continue;
    }
    if (stringValue) {
      if (field.type === "select" && field.options?.length && !field.options.includes(stringValue)) {
        errors.push({ field: `customFields.${field.name}`, message: `${field.label} must be a valid option` });
        continue;
      }
      if (field.type === "number" && Number.isNaN(Number(stringValue))) {
        errors.push({ field: `customFields.${field.name}`, message: `${field.label} must be a number` });
        continue;
      }
      if (stringValue.length > 1000) {
        errors.push({ field: `customFields.${field.name}`, message: `${field.label} cannot exceed 1000 characters` });
        continue;
      }
      sanitized[field.name] = stringValue;
    }
  }
  return { sanitized, errors };
}

module.exports = {
  DEFAULT_CATALOG_ITEMS,
  ensureDefaultCatalog,
  validateAndSanitizeCustomFields,
  resetSeedFlag: () => { seededOnce = false; },
  isSeeded: () => seededOnce,
};
