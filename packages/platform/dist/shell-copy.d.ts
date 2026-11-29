/**
 * Words the store shell (iOS/Android app) is allowed to say about access.
 *
 * Source: AgentShift origin/main src/lib/shell-copy.ts (97fca41), generalised: the
 * per-feature lines are product data passed in, the neutral sentences and the trial
 * notification are family law. RealShift and FundShift keep the same rule inline
 * ("isn't included in your account") without a module; this is that module.
 *
 * App Store 3.1.1 rejected RealShift twice because the app — the web canvas inside a
 * WKWebView — named plans, quoted prices and pointed at a purchase. Every server
 * message a user can read inside the app that is ABOUT access goes through here.
 *
 * Pure: no imports from Next, no I/O.
 */
/** The neutral sentence, for anything that has no specific wording. */
declare const NOT_INCLUDED = "That isn\u2019t included in your account.";
/** The neutral sentence for a trial / access wall. */
declare const ACCESS_PAUSED = "Your account doesn\u2019t currently include access. Everything you built is still here.";
/** What the app shows in place of plans when this account must not buy in the app. No price, no link, no "on the web". */
declare const PURCHASE_BLOCK_MESSAGE: {
    readonly demo: "This sample account can’t buy a plan.";
    readonly founder: "Your account already includes everything.";
    readonly external: "Your plan is billed outside the app.";
    readonly seat: "Your plan is managed by your organization.";
    readonly managed: "Your plan is billed outside the app.";
};
/** Words the shell copy may never contain (the same list the conformance kit scans for). */
declare const SHELL_FORBIDDEN_WORDS: RegExp;
interface ShellCopyOptions<F extends string> {
    /** Shell lines per feature, e.g. { hey_shift: "Hey Shift voice isn’t included in your account." }. Must be neutral. */
    shellFeature?: Partial<Record<F, string>>;
    /** Web lines per feature, e.g. { hey_shift: "Hey Shift voice is a Pro feature." }. */
    webFeature?: Partial<Record<F, string>>;
    /** Web wording for the trial wall. */
    webTrialEnded?: string;
    /** Web fallback for a feature with no line. */
    webNotIncluded?: string;
}
type AccessReason<F extends string> = "trial_ended" | F;
interface ShellCopy<F extends string> {
    /** The message a 402 carries. `shell` = the request came from the store shell. */
    accessMessage(reason: AccessReason<F>, opts: {
        shell: boolean;
    }): string;
}
/**
 * Build the product's access copy. Throws at startup when a shell line would sell
 * (a plan, price, trial or "on the web" in the shell is the 3.1.1 rejection).
 */
declare function createShellCopy<F extends string>(opts?: ShellCopyOptions<F>): ShellCopy<F>;
type TrialMilestone = "t3" | "t0";
/**
 * The in-app notification for a trial milestone. Notifications are read in the bell,
 * which renders inside the app too, and a stored row cannot know where it will be
 * read — so this is neutral everywhere. (Email keeps its plan links; email is read
 * outside the app.)
 */
declare function trialNotification(m: TrialMilestone, days: number): {
    title: string;
    body: string;
};

export { ACCESS_PAUSED, type AccessReason, NOT_INCLUDED, PURCHASE_BLOCK_MESSAGE, SHELL_FORBIDDEN_WORDS, type ShellCopy, type ShellCopyOptions, type TrialMilestone, createShellCopy, trialNotification };
