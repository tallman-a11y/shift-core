/**
 * Report + block decision logic for any place one person's words reach another
 * (App Store Guideline 1.2). Tables stay per product (RealShift message_reports /
 * message_blocks, migration 116; AgentShift 055); this is the shared, pure part.
 *
 * Source: AgentShift origin/main src/lib/moderation.ts (97fca41), itself ported from
 * RealShift (lib/messageThread.ts + mobile messageModeration.ts). Generalised: roles,
 * kinds and the product name are parameters; the support inbox is config.supportEmail.
 *
 * A thread block PAUSES the thread both ways (RealShift's rule): the blocker's reads hide
 * the other side, neither side can post until the blocker unblocks. A report never hides
 * content by itself — a moderator decides, within 24 hours (the review notes promise).
 */

export const REPORT_REVIEW_HOURS = 24;
export const REPORT_PROMISE = `Our team reviews every report within ${REPORT_REVIEW_HOURS} hours. The sender is not told who reported it.`;

export const REPORT_REASONS = [
  { id: "spam", label: "Spam" },
  { id: "harassment", label: "Harassment or abuse" },
  { id: "offensive", label: "Offensive or inappropriate" },
  { id: "scam", label: "Scam or fraud" },
  { id: "other", label: "Something else" },
] as const;
export type ReportReasonId = (typeof REPORT_REASONS)[number]["id"];

export const MAX_REPORT_DETAILS = 800;
export const MAX_REPORT_EXCERPT = 600;

/**
 * The stored reason: the picked label plus any detail the reporter typed, bounded. An
 * unknown reason id falls back to "Something else"; a report with no reason is still a report.
 */
export function cleanReportReason(reason: unknown, details: unknown): string {
  const picked = REPORT_REASONS.find((r) => r.id === reason) ?? REPORT_REASONS[REPORT_REASONS.length - 1];
  const extra = typeof details === "string" ? details.replace(/\s+/g, " ").trim().slice(0, MAX_REPORT_DETAILS) : "";
  return extra ? `${picked.label}: ${extra}` : picked.label;
}

/** Bound an excerpt (the server's copy of the reported text). */
export function reportExcerpt(text: unknown): string {
  return String(text ?? "").slice(0, MAX_REPORT_EXCERPT);
}

/** Who gets the report email: the support inbox plus ALERT_EMAILS (comma-separated), deduplicated. */
export function moderationRecipients(supportEmail: string, alertEmails?: string | null): string[] {
  const extra = (alertEmails ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  return Array.from(new Set([supportEmail.trim().toLowerCase(), ...extra]));
}

export type BlockRow = { blocker_user_id: string; blocked_role: string };

/**
 * The thread's state for one viewer in a two-role thread. `blocked` = the viewer blocked
 * the other side; `blockedByOthers` = the other side blocked the viewer. Any block row
 * pauses the thread.
 */
export function threadState(rows: BlockRow[], viewerUserId: string, viewerRole: string, otherRole: string): { blocked: boolean; blockedByOthers: boolean; paused: boolean } {
  const blocked = rows.some((r) => r.blocker_user_id === viewerUserId && r.blocked_role === otherRole);
  const blockedByOthers = rows.some((r) => r.blocker_user_id !== viewerUserId && r.blocked_role === viewerRole);
  return { blocked, blockedByOthers, paused: blocked || blockedByOthers || rows.length > 0 };
}

/** Hide the other side's messages from a viewer who blocked them. Hidden, never deleted. */
export function visibleMessages<M extends { sender: string }>(messages: M[], viewerRole: string, viewerBlocked: boolean): M[] {
  if (!viewerBlocked) return messages;
  return messages.filter((m) => m.sender === viewerRole);
}

/** May this viewer post? Never while the thread is paused by a block either way. */
export function canPost(state: { paused: boolean }): boolean {
  return !state.paused;
}

/**
 * May this reporter report this item? Only something they can see that someone ELSE
 * wrote (a caller cannot report their own words). The caller reads the item as the
 * reporter (RLS), so "can see" is already enforced by the read.
 */
export function canReport(item: { authorRole: string | null; authorUserId?: string | null } | null, reporter: { role: string; userId: string }): boolean {
  if (!item) return false;
  if (item.authorUserId && item.authorUserId === reporter.userId) return false;
  if (!item.authorUserId && item.authorRole === reporter.role) return false;
  return true;
}

/** The plain-text report email for the moderation inbox. */
export function reportEmail(r: {
  productName: string;
  reportId: string;
  /** Human words for the kind: "portal message", "client review" … */
  what: string;
  kind: string;
  targetId: string;
  reporterEmail: string | null;
  reporterRole: string;
  reportedRole: string | null;
  reason: string;
  excerpt: string;
  accountId: string | null;
}): { subject: string; text: string } {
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
    "Resolve: set the report's status to reviewed / actioned / dismissed (service role).",
  ].join("\n");
  return { subject: `[${r.productName}] Reported ${r.what} — ${r.reason.slice(0, 60)}`, text };
}
