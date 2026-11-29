'use strict';

// src/moderation.ts
var REPORT_REVIEW_HOURS = 24;
var REPORT_PROMISE = `Our team reviews every report within ${REPORT_REVIEW_HOURS} hours. The sender is not told who reported it.`;
var REPORT_REASONS = [
  { id: "spam", label: "Spam" },
  { id: "harassment", label: "Harassment or abuse" },
  { id: "offensive", label: "Offensive or inappropriate" },
  { id: "scam", label: "Scam or fraud" },
  { id: "other", label: "Something else" }
];
var MAX_REPORT_DETAILS = 800;
var MAX_REPORT_EXCERPT = 600;
function cleanReportReason(reason, details) {
  const picked = REPORT_REASONS.find((r) => r.id === reason) ?? REPORT_REASONS[REPORT_REASONS.length - 1];
  const extra = typeof details === "string" ? details.replace(/\s+/g, " ").trim().slice(0, MAX_REPORT_DETAILS) : "";
  return extra ? `${picked.label}: ${extra}` : picked.label;
}
function reportExcerpt(text) {
  return String(text ?? "").slice(0, MAX_REPORT_EXCERPT);
}
function moderationRecipients(supportEmail, alertEmails) {
  const extra = (alertEmails ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  return Array.from(/* @__PURE__ */ new Set([supportEmail.trim().toLowerCase(), ...extra]));
}
function threadState(rows, viewerUserId, viewerRole, otherRole) {
  const blocked = rows.some((r) => r.blocker_user_id === viewerUserId && r.blocked_role === otherRole);
  const blockedByOthers = rows.some((r) => r.blocker_user_id !== viewerUserId && r.blocked_role === viewerRole);
  return { blocked, blockedByOthers, paused: blocked || blockedByOthers || rows.length > 0 };
}
function visibleMessages(messages, viewerRole, viewerBlocked) {
  if (!viewerBlocked) return messages;
  return messages.filter((m) => m.sender === viewerRole);
}
function canPost(state) {
  return !state.paused;
}
function canReport(item, reporter) {
  if (!item) return false;
  if (item.authorUserId && item.authorUserId === reporter.userId) return false;
  if (!item.authorUserId && item.authorRole === reporter.role) return false;
  return true;
}
function reportEmail(r) {
  const text = [
    `A ${r.what} was reported in ${r.productName}. Review within ${REPORT_REVIEW_HOURS} hours.`,
    "",
    `Report id: ${r.reportId}`,
    `Kind: ${r.kind} (${r.targetId})`,
    `Reported by: ${r.reporterRole}${r.reporterEmail ? ` <${r.reporterEmail}>` : ""}`,
    `Reported party: ${r.reportedRole ?? "unknown"}`,
    `Account: ${r.accountId ?? "unknown"}`,
    `Reason: ${r.reason}`,
    "",
    "Excerpt:",
    r.excerpt || "(empty)",
    "",
    "Resolve: set the report's status to reviewed / actioned / dismissed (service role)."
  ].join("\n");
  return { subject: `[${r.productName}] Reported ${r.what} \u2014 ${r.reason.slice(0, 60)}`, text };
}

exports.MAX_REPORT_DETAILS = MAX_REPORT_DETAILS;
exports.MAX_REPORT_EXCERPT = MAX_REPORT_EXCERPT;
exports.REPORT_PROMISE = REPORT_PROMISE;
exports.REPORT_REASONS = REPORT_REASONS;
exports.REPORT_REVIEW_HOURS = REPORT_REVIEW_HOURS;
exports.canPost = canPost;
exports.canReport = canReport;
exports.cleanReportReason = cleanReportReason;
exports.moderationRecipients = moderationRecipients;
exports.reportEmail = reportEmail;
exports.reportExcerpt = reportExcerpt;
exports.threadState = threadState;
exports.visibleMessages = visibleMessages;
