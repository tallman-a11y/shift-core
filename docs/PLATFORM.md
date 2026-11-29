# @allshift/platform + @allshift/conformance

Two new shift-core packages (0.1.0, branch `platform-0.1`), built 2026-11-28 from `PLATFORM_PLAN.md`.

**Why they exist.** Only `@allshift/core` (the brain) and `@allshift/ui` (the canvas) were truly shared. Every other platform piece was copy-pasted into each product, and the copies drifted:

- RealShift's bot filter dropped 100% of iOS-app error reports from 11/14 to 11/28.
- AgentShift lacked the demo throwaway rule, which caused the iPad blank space.
- FundShift's Bearer path still hands mobile callers the service-role client.

Now there is one implementation of each piece, with product specifics in one `definePlatform({...})` config, and one checklist (`@allshift/conformance`) that turns every product red when it drifts.

- **`@allshift/platform`**: framework-light web platform modules. They run in Next route handlers, the Next proxy (edge), plain Node servers (the GroundShift backend) and the browser. Next-only and React-only helpers have their own subpaths.
- **`@allshift/conformance`**: the family checklist as a vitest kit. It has 32 rules in 5 profiles, written-reason allowlists, a CLI, and self-tests against pass/fail fixture repos.
- **`@allshift/shell`** (the Expo app shell): planned, not built here.

## 1. definePlatform: one config per product

```ts
// lib/platform.ts (each product keeps exactly one)
import { definePlatform, createClientPlatform } from "@allshift/platform";

export const platform = definePlatform({
  product: { name: "RealShift", slug: "realshift" },
  shell: { uaToken: "RealShiftApp", cookie: "rs_shell", bridgePrefix: "rs" }, // header "x-shift-shell", attr "data-shell" by default
  hosts: { canonical: "realshiftapp.com", allowed: ["www.realshiftapp.com"] },
  supportEmail: "support@allshiftai.com",
  plans: { order: ["starter", "pro", "team", "scale"], baseline: "starter" },
  apple: {
    bundleId: "com.allmanshift.realshift",
    products: {
      "com.allmanshift.realshift.pro.monthly": { plan: "pro", kind: "owner" },
      // …
      "com.allmanshift.realshift.contractor.pro.monthly": { plan: "pro", kind: "contractor" },
    },
    onStripeBilled: "refuse", // default; FundShift today behaves as "raise-only"
  },
  rateLimit: { limits: { shift: { limit: 40, windowMs: 3_600_000 } } }, // optional named budgets
});

export const { shell, bridges, speech, bot, reportClientError } = createClientPlatform(platform);
```

**Validation.** `definePlatform` checks the config at startup and throws `PlatformConfigError` listing every problem. Examples:

- the UA token must be one word ending in `App`;
- the cookie and header names must be lower case;
- the bridge prefix must be 2–4 letters;
- hosts must be bare host names;
- every App Store product ID must start with the bundle ID and map to a plan on the ladder.

**Bridge names.** These derive from `bridgePrefix`: `rs` gives `rs:subscribe`, `rs:signout`, `rs:speech`, `window.__RS_IAP`, `window.__RS_SPEECH` and `window.__rsSpeech`. These are exactly the names every shipped binary already uses, so no mobile change is needed.

The real configs for all three store products are in `packages/platform/src/__fixtures__/products.ts`. The GroundShift config is in the dry-run script (section 6).

## 2. Module map and sources

Each module's header comment names its source and explains why that source was chosen.

**Base rule.** Start from RealShift main (`83a8593`, the approved build), unless a sibling has a strictly newer fix.

**Runtime column.**
- `any` means it is pure: no Node or DOM APIs at import time.
- `client` means it touches `window` lazily and is a no-op on the server.

| Subpath | What | Source (most advanced) | Runtime |
|---|---|---|---|
| `/config` | `definePlatform`, `validatePlatformConfig`, `planRank`, `shellNames` | new | any |
| `/shell` | `createShell(config)` gives `isShellUA` / `isNativeShellUA` / `isShellRequest` / `detectShellClient` / `stampScript` / `appRule`. Also `isAppleWebViewUA` (`AppleWebKit && !Safari/`; iPad-as-Mac included), `isAndroidWebViewUA` (`; wv)`) and `shellAppRule(name)`. | AgentShift main `native-shell.ts` (real `FxiOS` casing, document guard). FundShift's configurable `<html>` attr. The cookie regex is now exact (`rs_shell=10` no longer matches). The app rule is RealShift `3fbf9d0`. | any |
| `/shell-copy` | `NOT_INCLUDED`, `ACCESS_PAUSED`, `createShellCopy({shellFeature, webFeature})` (throws if a shell line sells), `trialNotification`, `PURCHASE_BLOCK_MESSAGE`, `SHELL_FORBIDDEN_WORDS` | AgentShift `shell-copy.ts`, generalised | any |
| `/bridges` | `createBridges(config)`: `signOutEverywhere` (tells the app first, then `scope:"local"`; returns `inApp`), `notifyShellSignOut`, `nativeIapAvailable`, `openNativeSubscribe` (sends both `tier` and `plan`, so RS/FS and AS binaries all read it), `nativePlanFor` (only plans the app sells), `announcePlanRequired` + `PLAN_REQUIRED_EVENT` | AgentShift `native-sign-out.ts` + `native-iap.ts`. RealShift still signs out with GLOBAL scope. | client |
| `/speech` | `createNativeSpeech(config)` (native recognizer bridge), `chooseSpeechEngine` (**native → server → Web Speech**), `preferServerRecognition`, `shouldTranscribe` (never transcribe silence), `cleanTranscript` | RealShift `nativeSpeech.ts` = AgentShift; the engine order from RealShift `ChatInput` / `ShiftCompanion`; the silence gates from AgentShift `server-recognition.ts` / `transcript.ts` | client |
| `/react` | `useShell(shell)`, `useNativeIap(bridges)`, `useNativeSpeech(speech)`; built with a `"use client"` banner | RealShift `useShell.ts` / `nativeIap.ts` | client |
| `/next` | `isStoreShell(shell)` (reads `next/headers`) | RealShift `shell.server.ts` | Next server |
| `/iap` | See the IAP module notes below the table. | See the IAP module notes. | Node (`node:crypto`) |
| `/bot` | `createBotSignals({ isShell })`, `isLikelyBot` (**shell exempt FIRST**), `isUnloading`; server side `isBotUserAgent`, `isClientHangup` | RealShift `botSignals.ts` @ `5a33ba9` (AgentShift build2/infra exempts only on the zero-size rule); RealShift `siteVisits` BOT_PATTERN; AgentShift `client-hangup.ts` | client + any |
| `/errors` | `createClientErrorReporter({ endpoint, signals })`: **fetch(keepalive) first**, sendBeacon only in the failure path, text/plain body, 5 s duplicate drop, 10/min per tab, production only. Server side: `readClientErrorBody`, `clientReportLevel` (a client report is never escalated), `clip`. | AgentShift build2/infra `reportClientError.ts`, plus RealShift's production gate | client + any |
| `/rate-limit` | `createRateLimiter({ namespace, backend, limits, defaultLimit })`: Upstash REST (KV_* aliases, 1.5 s timeout, env read per call) → **fail open** to an in-memory sliding window; pluggable backend; named budgets with a conservative default. `getRateLimitKey` (`user:<id>:<route>`, id segments → `:id`), `routeOf`, `clientIp`, `rateLimitResponse`, `rateLimitHeaders`. | AgentShift build2/infra `shift/rateLimit.ts` + `ops/rate-limit.ts`; RealShift `2b48056` per-route keys; FundShift `ratelimit.ts` named budgets (its Supabase RPC plugs in as a backend) | any |
| `/cron` | `requireCron(req)` (**fails closed in every environment**, constant time, no `node:crypto` so it is edge-safe), `isAuthorizedCron`, `timingSafeEqualString`, `createCronGuard({ alert })` gives `CronFailures` / `cronQueryFailed` / `runCron` | AgentShift / FundShift `cron-auth.ts`; RealShift `cron-guard.ts` with the alert injected | any |
| `/moderation` | `REPORT_REASONS`, `cleanReportReason`, `reportExcerpt`, `moderationRecipients(supportEmail, ALERT_EMAILS)`, `threadState(rows, viewer, role, otherRole)`, `visibleMessages`, `canPost`, `canReport`, `reportEmail({ productName, … })` | AgentShift `moderation.ts` (itself ported from RealShift `messageThread`); tables stay per product | any |
| `/storage` | `ownsStoragePath`, `assertOwnedPath`, `ForeignPathError`, `ownsAllStoragePaths` | AgentShift `storage-owner.ts` (FundShift's is still in progress) | any |
| `/hosts` | `safeNext` (blocks `//` and `/\`), `isAllowedHost`, `isExternalUrl` (shell → system browser), `publicBaseUrl(config, NEXT_PUBLIC_APP_URL)` (an env value on a foreign host never reaches an email/SMS link), `publicUrl` | RealShift `mfa.ts` safeNext; the `NEXT_PUBLIC_APP_URL ?? "https://…"` pattern from ~10 RealShift files | any |
| `/auth` | `resolveAuthedUser(req, { cookieSession, verifyAccessToken, userClientForToken })`: cookie or Bearer, **always an RLS-scoped client**. Also `bearerToken`, `seatActivation`, `sessionProvesEmail`, `authMethodsOf`, `EMAIL_PROVING_METHODS`, `escapeLikePattern`. | RealShift `supabase/auth.ts` @ `a29c225`; `portals/activation.ts` @ `67a83a1` | any |
| `/demo` | `isThrowawayDemo({ isDemo, demoPersona, showcase, sharedDemo })`, `canvasPersistence(throwaway, saved)`, `demoPaymentsBlocked(db, userId, { table, column })` (403) | RealShift `dashboard/page.tsx` + `demoGuard.ts`; AgentShift build2/ui `canvas-session.ts` | any |
| `/checkout` | `shellCheckoutRefusal(shell, req)` (403), `appleBilledRefusal(billing_source)` (409) | FundShift fix/iap `checkoutGuard.ts` | any |
| `/privacy` | `checkDataCoverage({ ownedTables, exportTables, excluded, accountForeignKeys })`, `redactRow`, `REDACTED_COLUMNS` | AgentShift build2/infra `check-data-coverage.mjs` + `data-export.ts` | any |

**`/iap` module notes.**

What it exports:
- `verifyAppleJws` (pinned Apple Root CA G3, marker OIDs, signedDate validity, ES256);
- `decideAppleGrant`, `purchaseBlock`, `planNotification`, `resolveSubscriptionOwner`, `tokenAccountId`, `transactionEnded`, `isTestEnvironment`, `isFlaggedReviewAccount`;
- `applyAppleTransaction(config, store, tx, opts)`;
- `handleAppStoreNotification(signedPayload, { config, store, events })`;
- `verifyAndApplyTransaction`.

Where each part comes from:
- **Verifier:** FundShift fix/iap `appleIap.ts` (`c5f4cc94`), which equals the AgentShift hardening.
- **Grant decision:** AgentShift build2/backend `decideApply` (`e78e32b`). It adds three rules from FundShift: the founder rule, the stale-replay rule, and REFUND_REVERSED / DID_CHANGE_RENEWAL_PREF being applied. On top of those it adds a seat rule.
- **Sandbox rule:** RealShift's approved rule (`apps/web/lib/appleIap.ts` + `api/billing/apple/notifications`, approved 11/24). platform-0.1 briefly refused test grants to unflagged accounts; `platform-0.1-sandbox` reverted that (2026-11-28) because App Review buys in the sandbox, often on an account it just made.
- **Idempotency:** `notificationUUID` (AS + FS).

**Rules the IAP module now enforces for every product.** All of them are in `decideAppleGrant`, a pure function. Persistence is injected through `AppleIapStore`.

- The account already linked to the original transaction wins, then the `appAccountToken`, then the signed-in caller. Another account's subscription is a **409**.
- A test purchase (Sandbox, TestFlight, Xcode) **is applied for any account**, exactly like a production one. Refusing it is the 2.1(b) "an error message showed when we tapped Subscribe" rejection (RealShift 11/16).
- A Sandbox `DID_RENEW` is never re-applied (RealShift 11/08). A Sandbox EXPIRED / REFUND always applies, so a TestFlight plan lapses when the sandbox subscription ends; it only lowers an Apple-set plan. Every other Sandbox notice applies like a production one.
- `AppleAccountState.reviewAccount` and `NotificationDeps.isReviewAccount` are deprecated and no longer read.
- **The grant never lowers a Stripe, seat, founder or hand-set tier**, in any environment.
  - Stripe-billed: refuse (default), or raise-only.
  - Seat or hand-set plan at or above the product: the Apple IDs are recorded only.
  - An END lowers only a plan Apple set, and never one a live Stripe subscription pays for.
- Founders are never touched. The demo is refused. An older period of the same subscription never overrides the newer state, unless Apple revoked it.

**Things products still own:** tables and migrations, the Supabase clients, the routes themselves (which become thin wrappers), product copy, and the plan-specific entitlement logic.

**Drop-in seats for FundShift's in-progress work.**

| FundShift item | Where it lands |
|---|---|
| storage-owner | `/storage` |
| nativeSignOut | `/bridges` |
| transcribe silence guard | `/speech` `shouldTranscribe` / `cleanTranscript` |
| block / report | `/moderation` |
| the single send/consent gate | conformance `comms/single-send-gate` |
| check-rls | conformance `db/rls-enabled` |
| profiles column guard | product-side, for now |

## 3. @allshift/conformance

```ts
// conformance.test.ts: the one file a product adds
import { runFamilyConformance } from "@allshift/conformance";
import { platform } from "@/lib/platform";

runFamilyConformance({
  root: process.cwd(),                 // the web root (app/ or src/app/)
  platformConfig: platform,
  mobileRoot: "../realshift-mobile",   // optional → native-app profile
  messaging: true,                     // user↔user messaging → report + block required
  paths: { migrations: "../../supabase/migrations" },
  allow: [
    { rule: "shell/commerce-free", file: "app/pricing/page.tsx", reason: "Marketing page; the proxy redirects /pricing in the shell.", hits: { pricing: 3, founding: 2, "/pricing": 1 } },
  ],
});
```

- **Profiles:**
  - `brand` always runs;
  - `web`, `store-shell`, `ai-routes`, `native-app`.
  - Default: brand + web + store-shell + ai-routes, plus native-app when `mobileRoot` is set.
  - GroundShift today: `profiles: ["web", "ai-routes"]` for the web and the backend. Its driver app runs `["native-app"]`.
- **Severity:**
  - An `error` rule fails the suite.
  - A `warn` rule prints its findings.
  - `severity: { "platform/local-copies": "error" }` raises a rule after the migration; `"off"` silences one (it is still reported).
- **Allowlist:** each entry is `{ rule, file (or "dir/**"), reason (≥ 15 chars), match?, hits? }`.
  - An entry without a real reason does not count, and is reported as a problem itself.
  - A stale entry (one that matches nothing) fails.
  - Count rules (shell commerce) need the exact reviewed `hits`, so any change in wording fails until it is re-reviewed. This is AgentShift's `ALLOWED` mechanism.
- **CLI:** `shift-conformance --root <dir> --config <config.json> [--mobile <dir>] [--profiles a,b] [--messaging true] [--json]`. The pure engine is `checkConformance` / `formatReport` from `@allshift/conformance/check`.

### Rules

| Id | Profile | Sev | Checks |
|---|---|---|---|
| `config/valid` | brand | error | The config validates, and `supportEmail` is support@allshiftai.com |
| `brand/no-will` | brand | error | "Will" used as the assistant's name in any string, JSX text or prompt (web + mobile). The modal verb is ignored, and so are TTS voice-id props. |
| `brand/support-email` | brand | warn | Product-domain contact addresses other than the support inbox in user-facing code |
| `shell/stamp-script` | store-shell | error | The root layout inlines the pre-hydration `data-shell` stamp |
| `shell/no-ipad-ua` | store-shell | error | No `/iPad\|iPhone/` regex inside a shell/native detector |
| `shell/commerce-free` | store-shell | error | Commerce words in shell-reachable files (strings, template text, JSX text, `href`) with no shell gate in the file |
| `legal/privacy-terms-reachable` | store-shell, native-app | error | Privacy + Terms links on the (native) sign-in screen and the account screen (native or canvas) |
| `account/deletion-route` | store-shell | error | A deletion API route exists, exports POST/DELETE, accepts Bearer, and is called from the UI |
| `account/wall-exempts-account` | store-shell | error | A trial/plan wall (a redirect to /upgrade … in the proxy or a layout) exempts settings/deletion, and the legal pages within its scope |
| `auth/native-sign-out` | store-shell | error | No raw `auth.signOut()` in client code unless the shell is told first |
| `checkout/shell-refusal` | store-shell | error | Subscription checkouts and the billing portal refuse the shell (rent and fees are exempt, per 3.1.3(e)) |
| `moderation/report-block` | store-shell | error | When `messaging: true`, report and block routes exist |
| `checkout/demo-guard` | web | error | Stripe routes refuse demo accounts |
| `ui/fixed-overlay-portals` | web | error | A `fixed inset-0`-style overlay in a file that never calls `createPortal` |
| `canvas/demo-throwaway` | web | error | `<CanvasProvider\|CanvasHost persist>` hard-coded on |
| `bot/shell-exempt-first` | web | error | A local `isLikelyBot` must test the shell before any crawler rule (comments ignored) |
| `errors/bot-filtered` | web | error | The client error reporter checks `isLikelyBot` + `isUnloading` |
| `errors/fetch-before-beacon` | web | error | `sendBeacon` only inside a fetch failure path |
| `cron/guarded` | web | error | Every `/cron/` route, and every vercel.json cron path, checks the secret |
| `cron/fail-closed` | web | error | Local cron auth: no `===` / `!==` secret compare, and no fail-open when unset |
| `auth/no-bearer-service-role` | web | error | A Bearer path never returns a service-role client, and the service key never carries a user's token |
| `ratelimit/spend-routes` | web, ai-routes | error | Routes that spend (model, TTS/STT, email/SMS/voice, fax, paid data APIs) carry a limiter or are signed-caller / admin-only |
| `ratelimit/no-private-limiter` | web | warn | Route-local `Map` limiters |
| `ai/shell-app-rule` | ai-routes + store-shell | error | Every user-facing model route (not cron/webhook/admin) pushes the shell APP RULE |
| `comms/single-send-gate` | web | warn | Email/SMS provider SDKs or APIs called outside the declared send gate(s) |
| `db/rls-enabled` | web | error | Replays `supabase/migrations` (comments, drops and renames honoured); every public table enables RLS |
| `account/delete-cascade` | web | warn | `references auth.users` without ON DELETE CASCADE / SET NULL (static; confirm live) |
| `privacy/export-coverage` | web | error | When the product passes its export map: every owned table is exported or excluded with a reason |
| `platform/local-copies` | web | warn | Local re-implementations of platform symbols; raise to error once a product migrates |
| `native/plist-purpose-strings` | native-app | error | Purpose strings (or the expo plugin props) for every capability the app's deps (and the WebView) reach |
| `iap/products-match` | native-app, store-shell | error | App Store product IDs agree between the mobile code, the web code and the config |
| `native/shell-contract` | native-app + store-shell | error | The app sends the configured UA token and `x-shift-shell` |

**How the kit is tested.** `fixtures/pass` keeps every rule: the self-test asserts zero failures and zero skips. `fixtures/fail` breaks every rule: the self-test asserts each one reports, names the file and gives a fix. There are also allowlist mechanics tests and heuristic unit tests.

## 4. Dry-run drift map (2026-11-28 ~20:20 CT)

Read-only `git archive` copies:
- RealShift `origin/main` (83a8593): `apps/web` + `apps/mobile` + `supabase/migrations`;
- AgentShift `origin/main` (bd77b68, which now includes the build2 merges) + `agentshift-mobile` main;
- FundShift `origin/master` (48609252) + `lendshift-mobile` master;
- GroundShift: frontend main (28cb131), backend main (7e45bdf), gso-mobile master.

Nothing was migrated. Each product runs the kit with no allowlist, so every exception shows. The full reports are in the scratchpad `dryrun-out/*.txt`.

| Rule | RealShift | AgentShift | FundShift | GS web | GS backend | GS driver app |
|---|---|---|---|---|---|---|
| `brand/no-will` | pass | pass | pass | **FAIL 5** | pass | pass |
| `brand/support-email` | pass | pass | warn 35 | pass | pass | pass |
| `shell/commerce-free` | **FAIL 30** | **FAIL 3** | **FAIL 21** | · | · | · |
| `legal/privacy-terms-reachable` | pass | pass | pass | · | · | pass |
| `account/deletion-route` | pass | pass | **FAIL 1** | · | · | · |
| `account/wall-exempts-account` | n/a (no wall) | pass | pass | · | · | · |
| `auth/native-sign-out` | pass | pass | **FAIL 2** | · | · | · |
| `checkout/shell-refusal` | **FAIL 2** | **FAIL 2** | **FAIL 2** | · | · | · |
| `moderation/report-block` | pass | pass | **FAIL 1** | · | · | · |
| `checkout/demo-guard` | **FAIL 2** | pass | **FAIL 3** | pass | pass | · |
| `ui/fixed-overlay-portals` | **FAIL 24** | **FAIL 5** | **FAIL 10** | **FAIL 11** | pass | · |
| `bot/shell-exempt-first` | pass | **FAIL 1** | n/a (no filter) | n/a | n/a | · |
| `errors/bot-filtered` | pass | pass | **FAIL 1** | n/a | n/a | · |
| `cron/fail-closed` | **FAIL 2** | pass | pass | n/a | n/a | · |
| `auth/no-bearer-service-role` | pass | pass | **FAIL 1** | pass | pass | · |
| `ratelimit/spend-routes` | **FAIL 17** | pass | **FAIL 8** | pass | pass | · |
| `ratelimit/no-private-limiter` | pass | pass | warn 2 | warn 2 | pass | · |
| `ai/shell-app-rule` | **FAIL 58** | **FAIL 8** | **FAIL 40** | · | · | · |
| `comms/single-send-gate` | warn 2 | warn 2 | warn 13 | pass | warn 6 | · |
| `db/rls-enabled` | pass | pass | pass | **FAIL 6** | n/a | · |
| `account/delete-cascade` | warn 13 | pass | pass | pass | n/a | · |
| `platform/local-copies` | warn 16 | warn 19 | warn 8 | pass | pass | · |
| `native/plist-purpose-strings` | pass | pass | **FAIL 1** | · | · | pass |

Every product passes these rules: `config/valid`, `shell/stamp-script`, `shell/no-ipad-ua`, `canvas/demo-throwaway`, `errors/fetch-before-beacon`, `cron/guarded`, `iap/products-match`, `native/shell-contract`. `privacy/export-coverage` is not configured for any product yet. In the table, `·` means the profile is not active and `n/a` means the rule had nothing to check.

### The findings that matter most

1. **FundShift `lib/shift/auth.ts:30` hands Bearer callers the service-role client.**
   - This is the same IDOR RealShift fixed in `a29c225`.
   - 6 routes on master use `getAuthedUser`.
   - Its account deletion route reads only the cookie, so the native app cannot delete an account through it.
2. **Stripe subscription checkouts don't refuse the store shell in any product.**
   - RealShift `billing/checkout` + `billing/portal`; AgentShift and FundShift `stripe/checkout` + `stripe/portal`.
   - FundShift fix/iap (unmerged) adds `shellCheckoutRefusal`.
   - Today only the UI keeps the shell away from these routes.
3. **AgentShift's bot filter (build2/infra, now on main) checks crawler rules before the shell.** The shell is exempted only on the zero-size rule. RealShift's order (shell first, `5a33ba9`) is the family rule. **FundShift has no bot filter at all**: its error reporter sends crawler noise and unload aborts.
4. **RealShift `lib/cron-auth.ts`** compares the secret with `!==` and fails open outside production when the secret is unset. AgentShift and FundShift already fail closed.
5. **GroundShift's public marketing concierge is called "Will"** (`speakerName="Will"`, "I'm Will…", "with Will, the built-in assistant"). This breaks Tyler's 11/13 rule.
6. **GroundShift web: 6 brain tables have no RLS in its migrations** (`shift_memory`, `shift_feedback`, `shift_learning_outcomes`, `shift_collective_patterns`, `shift_training_jobs`, `shift_model_versions`). Check whether the live database differs.
7. **AI routes without the APP RULE:** RealShift 58, FundShift 40, AgentShift 8. RealShift pushes it only in `/api/chat` and `/api/companion`.
   - The fix is mechanical: one model-call seam that appends `shell.appRule` when `shell.isShellRequest(req)`.
   - Routes whose output never reaches a reader (title generation, parsers) can be allowlisted with that reason.
8. **Spend routes with no per-user limit:**
   - RealShift: 17, mostly invite and notification emails, TTS audio, rentcast-live (founder) and admin ingest.
   - FundShift: 8 (`callShift` routes, HeyGen, TTS). Its `callShift` has only a platform-wide cap, and that cap is off by default.
9. **FundShift:**
   - **No block route** (report only).
   - **`NSFaceIDUsageDescription`** is missing for `expo-local-authentication`, which rejects the upload.
   - **Two raw `auth.signOut()` calls** in client components: `AppCanvasShell`, `DangerZone`. The native sign-out is still in progress.
10. **Fixed overlays that never portal:** RealShift 24, FundShift 10, GroundShift 11, AgentShift 5. These are candidates. Each one either portals, or is allowlisted with the reason it can never sit under a transformed ancestor.
11. **Shell commerce:** most hits are marketing components that live outside a `components/landing` folder: RealShift `components/{Pricing,CTA,Footer,Navbar}`, FundShift `components/{Hero,Pricing,FinalCTA…}`. Other hits are the privacy/terms pages (Stripe named as a processor) and real-estate pricing.
    - AgentShift's reviewed `ALLOWED` list ports straight into `allow`. Its 3 remaining hits are `(app)/layout.tsx` (the wall redirect), `privacy/page.tsx` and `settings/BillingTab.tsx`, which all appear on that list.
    - Each product needs a one-time review, then `paths.marketing` plus allow entries.

## 5. Migration guide (per product, file by file)

**Order** (from PLATFORM_PLAN.md): AgentShift first, right after build2 merges. FundShift goes after its fix wave. RealShift goes last, as a pure refactor.

**Steps for every product:**
1. `npm install @allshift/platform @allshift/conformance` (the second as a dev dependency).
2. Add `lib/platform.ts` (section 1).
3. Add `conformance.test.ts` (section 3), with the allow entries from the review.
4. Swap imports file by file (below). Keep the old export names as re-exports from `lib/platform.ts` during the move, so call sites change in a second, mechanical pass.
5. Raise `platform/local-copies` to error once the local files are gone.

**Unchanged in every product:** Supabase clients, tables, migrations, product copy and the entitlement logic.

### AgentShift (`src/lib/…`; effort: about 1 day, the smallest)

| Delete | Import instead |
|---|---|
| `native-shell.ts` | `createShell(platform)` → `shell.isShellUA / isShellRequest / detectShellClient / stampScript`; `isNativeShellUA`; `inNativeShell` becomes `shell.detectShellClient` |
| `native-shell.server.ts` | `isStoreShell(shell)` from `/next` |
| `native-iap.ts` | `bridges.nativeIapAvailable / openNativeSubscribe / nativePlanFor / announcePlanRequired`, `PLAN_REQUIRED_EVENT`; `useNativeIap(bridges)` from `/react` |
| `native-sign-out.ts` | `bridges.signOutEverywhere / notifyShellSignOut` (same semantics: local scope, returns `inApp`) |
| `native-speech.ts`, `server-recognition.ts` gates, `transcript.ts` | `/speech` (`createNativeSpeech`, `shouldTranscribe`, `cleanTranscript`, `preferServerRecognition`, `chooseSpeechEngine`). Keep the MediaRecorder recorder itself. |
| `apple-iap.ts` | `/iap`. Implement `AppleIapStore` over `agents`: `stripeActive ← !!stripe_subscription_id && plan_status != canceled`, `seatPlan ← seatConferredPlan(seat)`. The `grant` / `end` writes are unchanged (`plan_status: canceled` on end). The routes become `verifyAndApplyTransaction` / `handleAppStoreNotification` with an `apple_iap_events` log. |
| `shell-copy.ts` | `createShellCopy({ shellFeature, webFeature })` + `trialNotification` |
| `shell-commerce-scan.ts` + `shell-commerce.test.ts` | conformance `shell/commerce-free`. Move `ALLOWED` into `allow` (`why` becomes `reason`, `hits` stays `hits`). Use `paths.marketing: ["src/components/landing"]` and keep `LegalPage` in scope. |
| `moderation.ts` (pure part) | `/moderation` (keep `resolveReportTarget` / `loadThreadState`, which hold the table logic) |
| `cron-auth.ts` | `/cron` `requireCron`, `isAuthorizedCron` |
| `storage-owner.ts` | `/storage` |
| `reportClientError.ts`, `botSignals.ts`, `client-hangup.ts` | `/errors` `createClientErrorReporter`, `/bot` `createBotSignals` (this **fixes the shell-first order**), `isClientHangup` |
| `ops/rate-limit.ts`, `shift/rateLimit.ts` | `/rate-limit`: `createRateLimiter({ namespace: "agentshift" })` keeps the `rl:agentshift:` keys |
| `canvas-session.ts` | `isThrowawayDemo({ isDemo, sharedDemo: true, showcase: demoParam === DEMO_INTRO_PARAM })` + `canvasPersistence` (keep `sanitizeCanvasLayout`) |
| `shift/auth.ts` (`getAuthedUser`) | `resolveAuthedUser` |
| `rate-limit-coverage.test.ts`, `data-export` coverage script | conformance `ratelimit/*`; `checkDataCoverage` (the script keeps the live-schema query) |

**Fix during the move:** add `shellCheckoutRefusal` to `stripe/checkout` and `stripe/portal`; add the APP RULE to 8 AI routes; portal 5 overlays.

### FundShift (`lib/…`; effort: about 1–2 days; land after the fix wave and fix/iap)

| Delete | Import instead |
|---|---|
| `shell.ts`, `shell.server.ts`, `useShell.ts` | `createShell(platform)` (config `attr: "data-native-shell"` keeps the CSS selectors), `isStoreShell`, `useShell` |
| `nativeIap.ts` (fix/iap) | `bridges` (`canNativeSubscribe` becomes `nativeIapAvailable`); the message still carries `tier` |
| `appleIap.ts` (fix/iap) | `/iap` with `onStripeBilled: "raise-only"` to keep today's behaviour, **or** switch to `"refuse"` (Tyler decides, see section 7). **Behaviour change:** a Sandbox purchase by an account not in `APPLE_IAP_REVIEW_ACCOUNTS` now grants (RealShift parity); the list no longer gates IAP. `decideApplePlan`'s trial-clock rule stays in the store's `write` (on `end`, set `trial_ends_at` when it is null). |
| `app/api/billing/apple/notifications/route.ts` (fix/iap) | `handleAppStoreNotification` (idempotency, other-app 200, 5xx-retry are all in the package) |
| `checkoutGuard.ts` (fix/iap) | `/checkout` |
| `cron-auth.ts` | `/cron` |
| `ratelimit.ts` | `createRateLimiter({ namespace: "fundshift", backend: supabaseRpcBackend, limits: LIMITS, defaultLimit })`. The RPC becomes a 10-line `RateLimitBackend`. Keep `checkAiDailyBudget`, which is product logic. |
| `shift/rateLimit.ts` | same limiter, with `getRateLimitKey` |
| `reportClientError.ts` | `createClientErrorReporter` + `createBotSignals` (**adds the missing bot / unload filter**) |
| `shift/auth.ts` | `resolveAuthedUser` with an anon-key `userClientForToken`. **This is the IDOR fix; do it first, even before migrating.** |
| in-progress storage-owner / nativeSignOut / transcribe guard / block-report | land them as imports of `/storage`, `/bridges`, `/speech`, `/moderation` instead of new local files |

**Also:** add the block route; add `NSFaceIDUsageDescription`; fix the deletion route to accept Bearer; add a per-user limit on `callShift` routes; resolve the 35 product-domain contact addresses (`brand/support-email`).

### RealShift (`apps/web/lib/…`; effort: about 2 days; a pure refactor, last)

| Delete | Import instead |
|---|---|
| `shell.ts` (`SHELL_*`, `isShellUA`, `isShellRequest`, `detectShellClient`, `SHELL_STAMP_SCRIPT`, `SHELL_APP_RULE`) | `shell.*` and `shell.appRule` (identical text with the product name) |
| `shell.server.ts`, `useShell.ts` | `/next` `isStoreShell`, `/react` `useShell` |
| `nativeIap.ts`, `nativeSignOut.ts`, `nativeSpeech.ts` | `bridges`, `speech`. **Behaviour change:** `signOutEverywhere` signs out with `scope: "local"`, not global. AppNav / ProfileForm already do that by hand. |
| `appleIap.ts` | `/iap`. The store maps `kind: "owner" → profiles(subscription_tier, billing_source)` and `"contractor" → contractors(plan, billing_source)`. The baseline on `end` is `starter` (owner) or `invited` (contractor); the store chooses it by kind. **Behaviour changes:** an active Apple purchase on a Stripe-billed owner is refused (409); a stale replay is ignored. |
| `botSignals.ts`, `reportClientError.ts`, `siteVisits.ts` `isBotUserAgent` | `/bot`, `/errors` (same order; the reporter adds the per-tab cap and the text/plain body) |
| `rateLimit.ts` | `createRateLimiter({ namespace: "realshift" })`. Note: keys move from `rl:<key>` to `rl:realshift:<key>`, which resets the current windows once (harmless: every window is an hour or less). |
| `cron-auth.ts` | `/cron` `requireCron`. **This fixes the timing compare and the fail-open outside production.** |
| `cron-guard.ts` | `createCronGuard({ alert: maybeAlert })` |
| `demoGuard.ts` | `demoPaymentsBlocked(adminClient, userId)` |
| `supabase/auth.ts` `getAuthedUser` | `resolveAuthedUser` (same posture) |
| `portals/activation.ts` | `/auth` `seatActivation`, `sessionProvesEmail` (`portals/roles.ts` stays) |
| `mfa.ts` `safeNext` | `/hosts` `safeNext` |

**Fix during the move:** `billing/checkout` + `billing/portal` shell refusal; the demo guard on `applications` and `tenant/pay-utility`; the APP RULE seam; review the 13 static `auth.users` FKs against the live schema; overlays.

### GroundShift (later phase; design only, nothing migrated)

- **Web (`gso/frontend`):**
  - profiles `web` + `ai-routes`;
  - rename the concierge to Shift;
  - RLS on the 6 brain tables;
  - move `concierge` and `voice/speak` onto `createRateLimiter`.
- **Backend (`gso/backend`, Express on Fly):**
  - the framework-free modules work as they are: `/rate-limit` (`getRateLimitKey({ url, headers })`), `/cron` `isAuthorizedCron(req.headers.authorization, secret)`, `/iap` if ever needed, `/bot` `isBotUserAgent` / `isClientHangup`;
  - conformance runs with `paths: { appDirs: [], sourceDirs: ["src"], routeDirs: ["src/api/routes/"], sendGates: ["src/services/email/mailer.ts", "src/services/sms/twilio.ts"] }`.
- **Driver app (`gso-mobile`):** profile `native-app` (purpose strings, legal links) now; `store-shell` rules never apply, because it has no WebView.

## 6. Re-running the dry run

The scratchpad scripts are kept with the report:
- `dryrun.mjs` holds the product configs, mobile roots and paths;
- `gen-fixtures.mjs` regenerates the conformance fixtures.

Re-archive with `git archive` (read-only), then run `node dryrun.mjs <archive dir> <out dir>`. The packaged equivalent is the `shift-conformance` CLI.

## 7. Open decisions for Tyler

1. **Apple purchase on a Stripe-billed account.** AgentShift **refuses** it (409, "ask Apple for a refund"), so a customer is never billed twice. FundShift **raises the plan** when the Apple tier is higher, which leaves Stripe billing the old plan. The default is `refuse`, and FundShift's config keeps `raise-only` until you choose.
2. **RealShift IAP behaviour changes** on migration: the refuse policy applies, matching AgentShift. The Sandbox rule does NOT change: test purchases grant for any account, as in RealShift's approved build.
