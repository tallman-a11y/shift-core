// Ported from AgentShift src/lib/storage-owner.test.ts, shell-copy.test.ts, moderation.test.ts;
// RealShift lib/__tests__/portals.test.ts (activation) and the demo / checkout / host rules.
import { describe, expect, it, vi } from "vitest";
import { assertOwnedPath, ForeignPathError, ownsAllStoragePaths, ownsStoragePath } from "./storage";
import { ACCESS_PAUSED, createShellCopy, NOT_INCLUDED, PURCHASE_BLOCK_MESSAGE, SHELL_FORBIDDEN_WORDS, trialNotification } from "./shell-copy";
import { canPost, canReport, cleanReportReason, MAX_REPORT_DETAILS, moderationRecipients, REPORT_PROMISE, reportEmail, threadState, visibleMessages } from "./moderation";
import { authMethodsOf, bearerToken, escapeLikePattern, resolveAuthedUser, seatActivation, sessionProvesEmail } from "./auth";
import { canvasPersistence, DEMO_PAYMENTS_MESSAGE, demoPaymentsBlocked, isThrowawayDemo, type RowReader } from "./demo";
import { appleBilledRefusal, shellCheckoutRefusal } from "./checkout";
import { isAllowedHost, isExternalUrl, publicBaseUrl, publicUrl, safeNext } from "./hosts";
import { checkDataCoverage, REDACTED, redactRow } from "./privacy";
import { createShell } from "./shell";
import { definePlatform } from "./config";
import { REALSHIFT } from "./__fixtures__/products";

const ME = "64d220a6-0000-4000-8000-000000000001";
const VICTIM = "cfe21f20-0000-4000-8000-000000000002";

describe("ownsStoragePath (AgentShift audit C1/C2)", () => {
  it("accepts every path shape the apps write", () => {
    for (const p of ["profile/signature.png", "doc-1/original.pdf", "doc-1/signatures/s1-initials.png", "drive/f1-Lease 2026.pdf", "fax/x.pdf"]) {
      expect(ownsStoragePath(ME, `${ME}/${p}`), p).toBe(true);
    }
  });
  it("refuses another owner's folder — the forged-signature attack", () => {
    expect(ownsStoragePath(ME, `${VICTIM}/profile/signature.png`)).toBe(false);
  });
  it("refuses traversal, empty segments, absolute and bare paths", () => {
    for (const p of [`${ME}/../${VICTIM}/a.png`, `${ME}/./x.pdf`, `${ME}//x.pdf`, `${ME}/`, `/${ME}/x.pdf`, ME, `${ME}\\x.pdf`, `${ME}x/a.pdf`]) {
      expect(ownsStoragePath(ME, p), p).toBe(false);
    }
  });
  it("refuses a missing owner or path", () => {
    expect(ownsStoragePath(null, `${ME}/x.pdf`)).toBe(false);
    expect(ownsStoragePath("", `${ME}/x.pdf`)).toBe(false);
    expect(ownsStoragePath(ME, null)).toBe(false);
    expect(ownsStoragePath(ME, "")).toBe(false);
  });
  it("assertOwnedPath throws on a foreign path; ownsAllStoragePaths checks a list", () => {
    expect(assertOwnedPath(ME, `${ME}/a.pdf`)).toBe(`${ME}/a.pdf`);
    expect(() => assertOwnedPath(ME, `${VICTIM}/a.pdf`)).toThrow(ForeignPathError);
    expect(ownsAllStoragePaths(ME, [`${ME}/a`, null])).toBe(true);
    expect(ownsAllStoragePaths(ME, [`${ME}/a`, `${VICTIM}/b`])).toBe(false);
  });
});

describe("shell copy (the 402 text)", () => {
  const FORBIDDEN = /\b(price|prices|pricing|plan|plans|tier|tiers|upgrade|subscribe|subscription|billing|billed|stripe|checkout|trial|founding|pro|brokerage|solo|team plan)\b|\$\d|on the web|website/i;
  const copy = createShellCopy<"hey_shift" | "family_referrals" | "cma_monthly">({
    shellFeature: { hey_shift: "Hey Shift voice isn’t included in your account.", family_referrals: "Family referrals aren’t included in your account." },
    webFeature: { hey_shift: "Hey Shift voice is a Pro feature." },
  });
  it("shell: names no plan, price or trial for any reason", () => {
    for (const r of ["trial_ended", "hey_shift", "family_referrals", "cma_monthly"] as const) {
      expect(copy.accessMessage(r, { shell: true })).not.toMatch(FORBIDDEN);
    }
    expect(copy.accessMessage("trial_ended", { shell: true })).toBe(ACCESS_PAUSED);
    expect(copy.accessMessage("cma_monthly", { shell: true })).toBe(NOT_INCLUDED);
    expect(copy.accessMessage("hey_shift", { shell: true })).toBe("Hey Shift voice isn’t included in your account.");
  });
  it("web: keeps the plan wording", () => {
    expect(copy.accessMessage("trial_ended", { shell: false })).toBe("Your trial has ended. Pick a plan to keep going.");
    expect(copy.accessMessage("hey_shift", { shell: false })).toBe("Hey Shift voice is a Pro feature.");
    expect(copy.accessMessage("cma_monthly", { shell: false })).toBe("Your plan does not include this.");
  });
  it("refuses at startup a shell line that sells", () => {
    expect(() => createShellCopy({ shellFeature: { x: "Upgrade to Pro on the web." } })).toThrow(/sells or names a plan/);
  });
  it("purchase-block lines are neutral; trial notifications never talk plans", () => {
    // Shown only in an IAP binary (plans may be named there), but never a price, a link or "on the web".
    for (const m of Object.values(PURCHASE_BLOCK_MESSAGE)) expect(m).not.toMatch(/$d|on the web|website|https?:|stripe/i);
    expect(SHELL_FORBIDDEN_WORDS.test("See plans")).toBe(true);
    for (const [m, d] of [["t0", 0], ["t3", 3], ["t3", 1]] as const) {
      const n = trialNotification(m, d);
      expect(`${n.title} ${n.body}`).not.toMatch(FORBIDDEN);
    }
    expect(trialNotification("t3", 1).title).toBe("Your account access changes in 1 day");
    expect(trialNotification("t3", 2.7).title).toBe("Your account access changes in 2 days");
  });
});

describe("moderation (report + block, App Store 1.2)", () => {
  it("cleans the reason: label + bounded detail; unknown → Something else", () => {
    expect(cleanReportReason("spam", "  buy   now ")).toBe("Spam: buy now");
    expect(cleanReportReason("bogus", null)).toBe("Something else");
    expect(cleanReportReason("other", "x".repeat(2000)).length).toBe("Something else: ".length + MAX_REPORT_DETAILS);
  });
  it("recipients: the support inbox plus valid ALERT_EMAILS, deduplicated", () => {
    expect(moderationRecipients("Support@AllShiftAI.com", "a@b.co, bad, SUPPORT@allshiftai.com")).toEqual(["support@allshiftai.com", "a@b.co"]);
  });
  it("a block pauses the thread both ways and hides only the blocked side", () => {
    const rows = [{ blocker_user_id: "u-agent", blocked_role: "client" }];
    expect(threadState(rows, "u-agent", "agent", "client")).toEqual({ blocked: true, blockedByOthers: false, paused: true });
    expect(threadState(rows, "u-client", "client", "agent")).toEqual({ blocked: false, blockedByOthers: true, paused: true });
    expect(threadState([], "u", "agent", "client").paused).toBe(false);
    expect(canPost({ paused: true })).toBe(false);
    const msgs = [{ sender: "agent", t: 1 }, { sender: "client", t: 2 }];
    expect(visibleMessages(msgs, "agent", true)).toEqual([{ sender: "agent", t: 1 }]);
    expect(visibleMessages(msgs, "agent", false)).toHaveLength(2);
  });
  it("you can only report someone else's words", () => {
    expect(canReport({ authorRole: "client" }, { role: "agent", userId: "a" })).toBe(true);
    expect(canReport({ authorRole: "agent" }, { role: "agent", userId: "a" })).toBe(false);
    expect(canReport({ authorRole: "tenant", authorUserId: "a" }, { role: "owner", userId: "a" })).toBe(false);
    expect(canReport(null, { role: "agent", userId: "a" })).toBe(false);
  });
  it("the report email names the product and the 24 h promise", () => {
    const e = reportEmail({ productName: "RealShift", reportId: "r1", what: "tenant message", kind: "thread_message", targetId: "m1", reporterEmail: "o@x.com", reporterRole: "owner", reportedRole: "tenant", reason: "Spam", excerpt: "hi", accountId: "acc" });
    expect(e.subject).toBe("[RealShift] Reported tenant message — Spam");
    expect(e.text).toContain("Review within 24 hours");
    expect(REPORT_PROMISE).toContain("24 hours");
  });
});

describe("auth: cookie or Bearer, always an RLS-scoped client (RealShift a29c225)", () => {
  type U = { id: string };
  const deps = (cookieUser: U | null, tokenUser: U | null) => {
    const made: string[] = [];
    return {
      made,
      d: {
        cookieSession: async () => ({ user: cookieUser, db: "cookie-db" }),
        verifyAccessToken: async (t: string) => (t === "good" ? tokenUser : null),
        userClientForToken: (t: string) => { made.push(t); return `user-db:${t}`; },
      },
    };
  };
  const req = (auth?: string) => new Request("https://x/api", { headers: auth ? { authorization: auth } : {} });
  it("the cookie session wins", async () => {
    const { d } = deps({ id: "c" }, { id: "b" });
    expect(await resolveAuthedUser(req("Bearer good"), d)).toEqual({ user: { id: "c" }, db: "cookie-db", via: "cookie" });
  });
  it("a valid Bearer gets a client built FROM THE TOKEN (RLS), never the verifier", async () => {
    const { d, made } = deps(null, { id: "b" });
    expect(await resolveAuthedUser(req("Bearer good"), d)).toEqual({ user: { id: "b" }, db: "user-db:good", via: "bearer" });
    expect(made).toEqual(["good"]);
  });
  it("a bad token, a throwing verifier, or no header → signed out", async () => {
    const { d } = deps(null, { id: "b" });
    expect((await resolveAuthedUser(req("Bearer bad"), d)).user).toBeNull();
    expect((await resolveAuthedUser(req(), d)).user).toBeNull();
    expect((await resolveAuthedUser(req("Bearer good"), { ...d, verifyAccessToken: async () => { throw new Error("x"); } })).user).toBeNull();
    expect(bearerToken(new Headers({ authorization: "Basic abc" }))).toBeNull();
    expect(bearerToken(new Headers({ authorization: "bearer  tok " }))).toBe("tok");
  });
});

describe("seat activation (RealShift 67a83a1)", () => {
  const seat = (s: Partial<{ email: string; auth_user_id: string | null; status: string }> = {}) => ({ email: "p@x.com", auth_user_id: null, status: "invited", ...s });
  it("token holder activates an unbound seat; idempotent for the same user; never re-binds", () => {
    expect(seatActivation(seat(), { id: "u1", email: "P@x.com" })).toEqual({ ok: true, email_matches: true, rebind: false });
    expect(seatActivation(seat(), { id: "u1", email: "other@x.com" })).toEqual({ ok: true, email_matches: false, rebind: false });
    expect(seatActivation(seat({ auth_user_id: "u1" }), { id: "u1" })).toMatchObject({ ok: true, rebind: true });
    expect(seatActivation(seat({ auth_user_id: "u2" }), { id: "u1" })).toEqual({ ok: false, reason: "other_account" });
    expect(seatActivation(seat({ status: "revoked" }), { id: "u1" })).toEqual({ ok: false, reason: "revoked" });
  });
  it("only an e-mail-proving session links a tenant/contractor", () => {
    const tok = (amr: unknown) => `h.${Buffer.from(JSON.stringify({ amr })).toString("base64url")}.s`;
    expect(authMethodsOf(tok([{ method: "otp" }, { method: "password" }]))).toEqual(["otp", "password"]);
    expect(sessionProvesEmail(tok([{ method: "magiclink" }]))).toBe(true);
    expect(sessionProvesEmail(tok([{ method: "password" }]))).toBe(false);
    expect(sessionProvesEmail("garbage")).toBe(false);
    expect(sessionProvesEmail(null)).toBe(false);
  });
  it("escapes ilike wildcards", () => {
    expect(escapeLikePattern("a_b%c*d\\e")).toBe("a\\_b\\%c\\*d\\\\e");
  });
});

describe("demo: throwaway canvas + payments guard", () => {
  it("RealShift: a persona demo or a showcase launch is throwaway; the persona-less review account persists", () => {
    expect(isThrowawayDemo({ isDemo: true, demoPersona: "flipper" })).toBe(true);
    expect(isThrowawayDemo({ isDemo: true, demoPersona: null })).toBe(false);
    expect(isThrowawayDemo({ isDemo: false, showcase: true })).toBe(true);
    expect(isThrowawayDemo({ isDemo: false })).toBe(false);
  });
  it("AgentShift: one shared demo account is always throwaway", () => {
    expect(isThrowawayDemo({ isDemo: true, sharedDemo: true })).toBe(true);
  });
  it("canvasPersistence: never persist, never restore when throwaway", () => {
    expect(canvasPersistence(true, { blocks: [] })).toEqual({ persist: false, savedSession: undefined });
    expect(canvasPersistence(false, { blocks: [] })).toEqual({ persist: true, savedSession: { blocks: [] } });
  });
  it("demoPaymentsBlocked: 403 for a demo profile, null otherwise or on a failed read", async () => {
    const db = (row: unknown, fail = false): RowReader => ({
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { if (fail) throw new Error("x"); return { data: row }; } }) }) }),
    });
    const r = await demoPaymentsBlocked(db({ is_demo: true }), "u");
    expect(r?.status).toBe(403);
    expect(await r?.json()).toEqual({ error: DEMO_PAYMENTS_MESSAGE, demo: true });
    expect(await demoPaymentsBlocked(db({ is_demo: false }), "u")).toBeNull();
    expect(await demoPaymentsBlocked(db(null), "u")).toBeNull();
    expect(await demoPaymentsBlocked(db(null, true), "u")).toBeNull();
    const spy = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { demo: true } }) }) }) }));
    expect((await demoPaymentsBlocked({ from: spy } as RowReader, "u", { table: "agents", column: "demo" }))?.status).toBe(403);
    expect(spy).toHaveBeenCalledWith("agents");
  });
});

describe("checkout guards (FundShift fix/iap)", () => {
  const shell = createShell(REALSHIFT);
  it("403 in the shell, null in a browser", () => {
    expect(shellCheckoutRefusal(shell, new Request("https://x", { headers: { "x-shift-shell": "ios" } }))?.status).toBe(403);
    expect(shellCheckoutRefusal(shell, new Request("https://x", { headers: { "user-agent": "Mozilla/5.0 Chrome/1 Safari/537.36" } }))).toBeNull();
  });
  it("409 for an Apple-billed account", () => {
    expect(appleBilledRefusal("apple")?.status).toBe(409);
    expect(appleBilledRefusal("stripe")).toBeNull();
    expect(appleBilledRefusal(null)).toBeNull();
  });
});

describe("hosts", () => {
  const cfg = definePlatform({
    product: { name: "RealShift", slug: "realshift" },
    shell: { uaToken: "RealShiftApp", cookie: "rs_shell", bridgePrefix: "rs" },
    hosts: { canonical: "realshiftapp.com", allowed: ["www.realshiftapp.com"], previewSuffixes: ["-tallman.vercel.app"] },
    supportEmail: "support@allshiftai.com",
  });
  it("safeNext: same-origin paths only", () => {
    expect(safeNext("/dashboard?x=1")).toBe("/dashboard?x=1");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "evil", "", null, "/a\nb"]) expect(safeNext(bad as string, "/home")).toBe("/home");
  });
  it("isAllowedHost: canonical, allowed, previews; case and port insensitive", () => {
    expect(isAllowedHost(cfg, "WWW.realshiftapp.com:443")).toBe(true);
    expect(isAllowedHost(cfg, "rs-abc-tallman.vercel.app")).toBe(true);
    expect(isAllowedHost(cfg, "-tallman.vercel.app")).toBe(false);
    expect(isAllowedHost(cfg, "realshiftapp.com.evil.com")).toBe(false);
    expect(isAllowedHost(cfg, "evil-tallman.vercel.app.evil.com")).toBe(false);
  });
  it("isExternalUrl: the shell opens other hosts in the system browser", () => {
    expect(isExternalUrl(cfg, "https://www.realshiftapp.com/x")).toBe(false);
    expect(isExternalUrl(cfg, "https://maps.apple.com/?q=1")).toBe(true);
    expect(isExternalUrl(cfg, "/relative")).toBe(false);
  });
  it("publicBaseUrl: the env value only when it is https on an allowed host (localhost allowed)", () => {
    expect(publicBaseUrl(cfg, "https://www.realshiftapp.com/")).toBe("https://www.realshiftapp.com");
    expect(publicBaseUrl(cfg, "https://evil.com")).toBe("https://realshiftapp.com");
    expect(publicBaseUrl(cfg, "http://www.realshiftapp.com")).toBe("https://realshiftapp.com");
    expect(publicBaseUrl(cfg, "http://localhost:3000")).toBe("http://localhost:3000");
    expect(publicBaseUrl(cfg, undefined)).toBe("https://realshiftapp.com");
    expect(publicUrl(cfg, "/maintenance", "https://www.realshiftapp.com")).toBe("https://www.realshiftapp.com/maintenance");
    expect(publicUrl(cfg, "//evil.com")).toBe("https://realshiftapp.com/");
  });
});

describe("privacy: export coverage + deletion never blocked (AgentShift build2/infra)", () => {
  it("every owned table is exported or excluded with a reason; FKs cascade", () => {
    expect(checkDataCoverage({ ownedTables: { contacts: ["agent_id"] }, exportTables: { contacts: "agent_id" }, excluded: {} })).toEqual([]);
    const p = checkDataCoverage({
      ownedTables: { contacts: ["agent_id"], sms: ["agent_id"], logs: ["user_id"] },
      exportTables: { contacts: "owner_id" },
      excluded: { logs: "ops" },
      accountForeignKeys: [{ table: "notes", column: "user_id", references: "auth.users", onDelete: "a" }, { table: "x", column: "y", references: "auth.users", onDelete: "c" }],
    });
    expect(p.join("\n")).toMatch(/"sms".*neither exported nor excluded/);
    expect(p.join("\n")).toMatch(/contacts\.owner_id/);
    expect(p.join("\n")).toMatch(/"logs" needs a written reason/);
    expect(p.join("\n")).toMatch(/notes\.user_id → auth\.users is ON DELETE NO ACTION/);
    expect(p).toHaveLength(4);
  });
  it("redactRow replaces credentials, keeps nulls", () => {
    expect(redactRow({ id: 1, access_token: "t", refresh_token: null, embedding: [1] })).toEqual({ id: 1, access_token: REDACTED, refresh_token: null, embedding: REDACTED });
  });
});
