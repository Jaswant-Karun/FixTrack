const IMPACT_URGENCY_MATRIX = {
  Critical: { Critical: "Critical", High: "Critical", Medium: "High", Low: "High" },
  High: { Critical: "Critical", High: "Critical", Medium: "High", Low: "Medium" },
  Medium: { Critical: "High", High: "High", Medium: "Medium", Low: "Low" },
  Low: { Critical: "Medium", High: "Medium", Medium: "Low", Low: "Low" },
};

const PRIORITY_TO_SEVERITY = {
  Critical: "SEV-1",
  High: "SEV-2",
  Medium: "SEV-3",
  Low: "SEV-4",
};

const SEVERITY_TO_PRIORITY = {
  "SEV-1": "Critical",
  "SEV-2": "High",
  "SEV-3": "Medium",
  "SEV-4": "Low",
};

function derivePriorityFromAssessment(impact = "Medium", urgency = "Medium") {
  return IMPACT_URGENCY_MATRIX[impact]?.[urgency] || "Medium";
}

function severityFromPriority(priority = "Medium") {
  return PRIORITY_TO_SEVERITY[priority] || "SEV-3";
}

function priorityFromSeverity(severity = "SEV-3") {
  return SEVERITY_TO_PRIORITY[severity] || "Medium";
}

module.exports = {
  IMPACT_URGENCY_MATRIX,
  PRIORITY_TO_SEVERITY,
  SEVERITY_TO_PRIORITY,
  derivePriorityFromAssessment,
  severityFromPriority,
  priorityFromSeverity,
};
