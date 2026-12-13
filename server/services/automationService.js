const mongoose = require("mongoose");
const { Ticket, categories, priorities, statuses } = require("../models/Ticket");
const { Team } = require("../models/Team");
const User = require("../models/User");
const Activity = require("../models/Activity");
const { AutomationRule, triggerTypes, conditionFields, actionTypes } = require("../models/AutomationRule");
const AutomationExecution = require("../models/AutomationExecution");
const { notifyUsers, notifyTicketTeams } = require("./notificationService");
const { severityFromPriority } = require("./incidentService");

const notificationRecipients = ["ticket_creator", "assigned_agent", "team_members"];

function validationError(message) {
  return Object.assign(new Error(message), { statusCode: 422 });
}

function idString(value) {
  const id = value?._id || value;
  return id ? id.toString() : "";
}

async function validateRuleDefinition(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Provide a valid automation rule");
  }
  if (typeof input.name !== "string" || input.name.trim().length < 2 || input.name.trim().length > 80) {
    throw validationError("Rule name must be between 2 and 80 characters");
  }
  if (input.description !== undefined && (typeof input.description !== "string" || input.description.length > 300)) {
    throw validationError("Rule description cannot exceed 300 characters");
  }
  if (!triggerTypes.includes(input.trigger)) throw validationError("Choose a supported trigger");
  if (!Array.isArray(input.conditions) || input.conditions.length > 4) {
    throw validationError("Provide no more than four rule conditions");
  }
  if (!Array.isArray(input.actions) || input.actions.length < 1 || input.actions.length > 10) {
    throw validationError("Provide between one and ten rule actions");
  }
  if (input.trigger === "sla_threshold_reached") {
    if (!["warning", "breach"].includes(input.slaThreshold)) {
      throw validationError("SLA threshold rules must select warning or breach");
    }
  } else if (input.slaThreshold) {
    throw validationError("SLA threshold can only be set for SLA threshold triggers");
  }
  if (input.trigger === "category_matched" && !input.conditions.some((condition) => condition.field === "category")) {
    throw validationError("Category-matched triggers require a category condition");
  }

  const fields = new Set();
  for (const condition of input.conditions) {
    if (!condition || !conditionFields.includes(condition.field) || (condition.operator || "equals") !== "equals") {
      throw validationError("Conditions must use a supported field and the equals operator");
    }
    if (fields.has(condition.field)) throw validationError("Each condition field may only be used once");
    fields.add(condition.field);
    if (typeof condition.value !== "string" || !condition.value.trim()) {
      throw validationError("Each condition needs a value");
    }
    if (condition.field === "priority" && !priorities.includes(condition.value)) {
      throw validationError("Condition priority is invalid");
    }
    if (condition.field === "category" && !categories.includes(condition.value)) {
      throw validationError("Condition category is invalid");
    }
    if (condition.field === "status" && !statuses.includes(condition.value)) {
      throw validationError("Condition status is invalid");
    }
    if (condition.field === "team" && condition.value !== "unassigned") {
      if (!mongoose.isValidObjectId(condition.value) || !(await Team.exists({ _id: condition.value }))) {
        throw validationError("Condition team does not exist");
      }
    }
  }

  for (const action of input.actions) {
    if (!action || !actionTypes.includes(action.type)) throw validationError("Choose a supported action");
    if (action.type === "assign_team") {
      if (
        !mongoose.isValidObjectId(action.value) ||
        !(await Team.exists({ _id: action.value, isActive: true }))
      ) {
        throw validationError("Assignment actions must target an active support team");
      }
    } else if (action.type === "set_priority" && !priorities.includes(action.value)) {
      throw validationError("Priority action value is invalid");
    } else if (
      action.type === "add_tag" &&
      (typeof action.value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,39}$/.test(action.value.trim()))
    ) {
      throw validationError("Tags must be 1 to 40 letters, numbers, spaces, dots, underscores, or hyphens");
    } else if (
      action.type === "send_notification" &&
      (typeof action.value !== "string" || !action.value.trim() || action.value.trim().length > 280 ||
        !notificationRecipients.includes(action.recipient))
    ) {
      throw validationError("Notification actions need a message and an allowed recipient group");
    } else if (
      action.type === "escalate_ticket" &&
      !["1", "2", "3"].includes(String(action.value))
    ) {
      throw validationError("Escalation level must be 1, 2, or 3");
    }
  }
}

function evaluateConditions(rule, ticket) {
  const results = rule.conditions.map((condition) => {
    let actual = "";
    if (condition.field === "team") {
      actual = idString(ticket.team) || "unassigned";
    } else {
      actual = ticket[condition.field] || "";
    }
    actual = actual.toString();
    return {
      field: condition.field,
      expected: condition.value,
      actual,
      matched: actual === condition.value,
    };
  });
  return { results, matches: results.every((result) => result.matched) };
}

async function executeAction({ action, rule, ticket, execution, actionIndex }) {
  if (action.type === "assign_team") {
    if (["Resolved", "Closed", "Cancelled"].includes(ticket.status)) {
      throw new Error("Cannot assign a closed ticket to a team");
    }
    const [team, previousTeamRecord] = await Promise.all([
      Team.findOne({ _id: action.value, isActive: true }),
      ticket.team ? Team.findById(ticket.team).select("name members leader") : null,
    ]);
    if (!team) throw new Error("Assignment target is no longer an active support team");
    const previousTeamId = idString(ticket.team) || "Unassigned";
    const previousTeamName = previousTeamRecord?.name || "Unassigned";
    if (previousTeamId === team._id.toString() && !ticket.assignedTo) {
      return { type: action.type, status: "skipped", message: `Already assigned to ${team.name}` };
    }
    const previousAssignee = ticket.assignedTo;
    ticket.team = team._id;
    ticket.assignedTo = null;
    await ticket.save();
    await Activity.create({
      ticket: ticket._id,
      performedBy: null,
      action: "team_assigned",
      previousValue: previousTeamName,
      newValue: team.name,
    });
    await notifyTicketTeams({
      teams: [previousTeamRecord, team],
      type: previousTeamRecord ? "ticket_reassigned" : "ticket_assigned",
      title: `${previousTeamRecord ? "Team reassigned" : "Team assigned"}: ${ticket.ticketNumber}`,
      message: previousTeamRecord
        ? `"${ticket.title}" moved from ${previousTeamRecord.name} to ${team.name}.`
        : `"${ticket.title}" was assigned to ${team.name}.`,
      eventKey: `automation-team-assignment:${execution._id}:${actionIndex}`,
      ticketId: ticket._id,
      excludeUserIds: [previousAssignee],
    });
    if (previousAssignee) {
      await notifyUsers({
        recipients: [previousAssignee],
        type: "ticket_reassigned",
        title: `Reassigned: ${ticket.ticketNumber}`,
        message: `"${ticket.title}" was moved to the ${team.name} team queue.`,
        eventKey: `automation-team-assignment:${execution._id}:${actionIndex}:previous-assignee`,
        ticketId: ticket._id,
      });
    }
    return { type: action.type, status: "succeeded", message: `Assigned to ${team.name}` };
  }

  if (action.type === "set_priority") {
    if (ticket.priority === action.value) {
      return { type: action.type, status: "skipped", message: `Priority is already ${action.value}` };
    }
    const previousPriority = ticket.priority;
    const previousSeverity = ticket.severity;
    ticket.priority = action.value;
    ticket.severity = severityFromPriority(action.value);
    const { applyTicketSlaSync } = require("./slaService");
    await applyTicketSlaSync(ticket);
    await Activity.create({
      ticket: ticket._id,
      performedBy: null,
      action: "priority_changed",
      previousValue: previousPriority,
      newValue: ticket.priority,
    });
    if (previousSeverity !== ticket.severity) {
      await Activity.create({
        ticket: ticket._id,
        performedBy: null,
        action: "severity_changed",
        previousValue: previousSeverity,
        newValue: ticket.severity,
      });
    }
    return { type: action.type, status: "succeeded", message: `Priority set to ${ticket.priority}` };
  }

  if (action.type === "add_tag") {
    const tag = action.value.trim().toLowerCase();
    ticket.tags ||= [];
    if (ticket.tags.some((existing) => existing.toLowerCase() === tag)) {
      return { type: action.type, status: "skipped", message: `Tag "${tag}" already exists` };
    }
    ticket.tags.push(tag);
    await ticket.save();
    await Activity.create({
      ticket: ticket._id,
      performedBy: null,
      action: "updated",
      newValue: `Automation added tag "${tag}"`,
    });
    return { type: action.type, status: "succeeded", message: `Added tag "${tag}"` };
  }

  if (action.type === "send_notification") {
    let recipients = [];
    if (action.recipient === "ticket_creator") recipients = [ticket.createdBy];
    if (action.recipient === "assigned_agent") recipients = [ticket.assignedTo];
    if (action.recipient === "team_members" && ticket.team) {
      const team = await Team.findById(ticket.team).select("members leader");
      recipients = team ? [...team.members, team.leader].filter(Boolean) : [];
    }
    if (!recipients.filter(Boolean).length) {
      return { type: action.type, status: "skipped", message: "No eligible notification recipients" };
    }
    await notifyUsers({
      recipients,
      type: "ticket_updated",
      title: `Automation: ${rule.name}`,
      message: `${action.value.trim()} (${ticket.ticketNumber})`,
      eventKey: `automation:${execution._id}:${actionIndex}`,
      ticketId: ticket._id,
    });
    return { type: action.type, status: "succeeded", message: "Notification sent" };
  }

  if (action.type === "escalate_ticket") {
    if (!["Open", "In Progress"].includes(ticket.status)) {
      throw new Error("Only active tickets can be escalated");
    }
    const level = Number(action.value);
    if ((ticket.escalationLevel || 0) >= level) {
      return { type: action.type, status: "skipped", message: `Ticket is already at escalation level ${ticket.escalationLevel}` };
    }
    const previousLevel = ticket.escalationLevel || 0;
    ticket.escalationLevel = level;
    ticket.escalatedAt = new Date();
    ticket.escalationReason = `Escalated by automation rule "${rule.name}"`;
    await ticket.save();
    await Activity.create({
      ticket: ticket._id,
      performedBy: null,
      action: "escalated",
      previousValue: `Level ${previousLevel}`,
      newValue: `Level ${level}`,
    });
    return { type: action.type, status: "succeeded", message: `Escalated to level ${level}` };
  }

  throw new Error("Unsupported automation action");
}

async function processAutomationEvent({ ticket: ticketInput, ticketId, trigger, eventKey, metadata = {} }) {
  if (!triggerTypes.includes(trigger) || typeof eventKey !== "string" || !eventKey) {
    throw new Error("Automation event requires a supported trigger and event key");
  }
  const ticket = ticketInput?._id
    ? ticketInput
    : await Ticket.findById(ticketId || ticketInput);
  if (!ticket) return [];
  const ruleFilter = { enabled: true, trigger };
  if (trigger === "sla_threshold_reached") ruleFilter.slaThreshold = metadata.threshold;
  const rules = await AutomationRule.find(ruleFilter).sort({ createdAt: 1, _id: 1 });
  const executions = [];

  for (const rule of rules) {
    let execution;
    try {
      execution = await AutomationExecution.create({
        rule: rule._id,
        ruleName: rule.name,
        ticket: ticket._id,
        ticketNumber: ticket.ticketNumber,
        trigger,
        eventKey: `${rule._id}:${eventKey}`,
        status: "running",
      });
    } catch (error) {
      if (error?.code === 11000) continue;
      throw error;
    }

    const { results: conditionResults, matches } = evaluateConditions(rule, ticket);
    execution.conditionResults = conditionResults;
    if (!matches) {
      execution.status = "skipped";
      execution.finishedAt = new Date();
      await execution.save();
      executions.push(execution);
      continue;
    }

    const actionResults = [];
    try {
      for (const [actionIndex, action] of rule.actions.entries()) {
        actionResults.push(await executeAction({ action, rule, ticket, execution, actionIndex }));
      }
      execution.status = "succeeded";
    } catch (error) {
      execution.status = "failed";
      execution.error = error.message || "Automation action failed";
    }
    execution.actionResults = actionResults;
    execution.finishedAt = new Date();
    await execution.save();
    executions.push(execution);
  }
  return executions;
}

async function testRuleConditions(rule, ticket) {
  const { results, matches } = evaluateConditions(rule, ticket);
  return { matches, conditions: results };
}

async function processTicketCreatedEvent(ticket, eventKey) {
  await processAutomationEvent({ ticket, trigger: "ticket_created", eventKey: `${eventKey}:created` });
  await processAutomationEvent({ ticket, trigger: "category_matched", eventKey: `${eventKey}:category` });
}

async function processTicketChangeEvents(ticket, previous, eventKey) {
  const changedFields = [
    ["priority", "priority_changed"],
    ["status", "status_changed"],
    ["category", "category_matched"],
  ];
  for (const [field, trigger] of changedFields) {
    if (previous[field] !== ticket[field]) {
      await processAutomationEvent({
        ticket,
        trigger,
        eventKey: `${eventKey}:${field}`,
      });
    }
  }
}

module.exports = {
  validateRuleDefinition,
  evaluateConditions,
  processAutomationEvent,
  processTicketCreatedEvent,
  processTicketChangeEvents,
  testRuleConditions,
};
