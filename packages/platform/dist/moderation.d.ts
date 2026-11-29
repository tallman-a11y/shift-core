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
declare const REPORT_REVIEW_HOURS = 24;
declare const REPORT_PROMISE = "Our team reviews every report within 24 hours. The sender is not told who reported it.";
declare const REPORT_REASONS: readonly [{
    readonly id: "spam";
    readonly label: "Spam";
}, {
    readonly id: "harassment";
    readonly label: "Harassment or abuse";
}, {
    readonly id: "offensive";
    readonly label: "Offensive or inappropriate";
}, {
    readonly id: "scam";
    readonly label: "Scam or fraud";
}, {
    readonly id: "other";
    readonly label: "Something else";
}];
type ReportReasonId = (typeof REPORT_REASONS)[number]["id"];
declare const MAX_REPORT_DETAILS = 800;
declare const MAX_REPORT_EXCERPT = 600;
/**
 * The stored reason: the picked label plus any detail the reporter typed, bounded. An
 * unknown reason id falls back to "Something else"; a report with no reason is still a report.
 */
declare function cleanReportReason(reason: unknown, details: unknown): string;
/** Bound an excerpt (the server's copy of the reported text). */
declare function reportExcerpt(text: unknown): string;
/** Who gets the report email: the support inbox plus ALERT_EMAILS (comma-separated), deduplicated. */
declare function moderationRecipients(supportEmail: string, alertEmails?: string | null): string[];
type BlockRow = {
    blocker_user_id: string;
    blocked_role: string;
};
/**
 * The thread's state for one viewer in a two-role thread. `blocked` = the viewer blocked
 * the other side; `blockedByOthers` = the other side blocked the viewer. Any block row
 * pauses the thread.
 */
declare function threadState(rows: BlockRow[], viewerUserId: string, viewerRole: string, otherRole: string): {
    blocked: boolean;
    blockedByOthers: boolean;
    paused: boolean;
};
/** Hide the other side's messages from a viewer who blocked them. Hidden, never deleted. */
declare function visibleMessages<M extends {
    sender: string;
}>(messages: M[], viewerRole: string, viewerBlocked: boolean): M[];
/** May this viewer post? Never while the thread is paused by a block either way. */
declare function canPost(state: {
    paused: boolean;
}): boolean;
/**
 * May this reporter report this item? Only something they can see that someone ELSE
 * wrote (a caller cannot report their own words). The caller reads the item as the
 * reporter (RLS), so "can see" is already enforced by the read.
 */
declare function canReport(item: {
    authorRole: string | null;
    authorUserId?: string | null;
} | null, reporter: {
    role: string;
    userId: string;
}): boolean;
/** The plain-text report email for the moderation inbox. */
declare function reportEmail(r: {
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
}): {
    subject: string;
    text: string;
};

export { type BlockRow, MAX_REPORT_DETAILS, MAX_REPORT_EXCERPT, REPORT_PROMISE, REPORT_REASONS, REPORT_REVIEW_HOURS, type ReportReasonId, canPost, canReport, cleanReportReason, moderationRecipients, reportEmail, reportExcerpt, threadState, visibleMessages };
