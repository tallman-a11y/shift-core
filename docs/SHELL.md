# @allshift/shell — the shared mobile app shell

`packages/shell` (`@allshift/shell` 0.1.0) is the Expo / React Native shell every Shift iOS
app runs: the canvas WebView, Apple In-App Purchase, the subscribe screen, the native
speech bridge, account helpers, forgot-password, push routing, telemetry, OTA-at-launch,
the OTA preflight, the Duo decision and MarkdownText. Each product states what makes it
*that* product once, in `defineShell({...})`; everything else is shared code.

Why: the three store apps (RealShift, AgentShift, FundShift) were copy-paste ports of one
another and had drifted (see `PLATFORM_PLAN`): FundShift had the best navigation rules and
IAP settle rule, AgentShift the best sign-out and push handling, RealShift the onboarding
flow and Android back. The shell takes the most advanced version of each, with its source
noted in the module header.

> ⛔ **Adopting the shell needs a NEW binary for each app.** Never OTA it onto an older
> build: the shell changes native-facing behaviour (bridge flags, IAP listeners, the speech
> module lookup) and an OTA reaches every binary with the same runtime version. Bump
> `version` in app.json (runtimeVersion policy `appVersion`), build, submit, and only then
> OTA follow-ups to that new version.
>
> ⛔ **RealShift migrates LAST and carefully**: it is live (1.1.0 approved 11/24, 1.1.1 in
> flight). Its migration is a pure refactor with no behaviour change, behind a new binary.

---

## 1. Install

```bash
npm install @allshift/shell
```

Install it from the **registry or a tarball** (`npm pack` → `"file:./allshift-shell-0.1.0.tgz"`),
never a `file:` link to the `packages/shell` directory: a directory link resolves react /
react-native from shift-core's own `node_modules` and Metro bundles TWO copies — the exact
build-23 crash (memory `reference_realshift_ota_from_worktree_crash`). `shift-ota-preflight`
refuses that layout.

### Peer dependencies (the app installs and autolinks them)

| Peer | Range | Needed by | Optional |
|---|---|---|---|
| `expo` | >=54 | everything (`requireOptionalNativeModule`) | no |
| `react` | >=19.1 | components | no |
| `react-native` | >=0.81 | everything but the root entry | no |
| `expo-constants` | >=18 | canvas (UA version), telemetry, push | no |
| `expo-router` | >=6 | canvas, subscribe | yes |
| `react-native-safe-area-context` | >=5.6 | canvas, subscribe, forgot-password | yes |
| `react-native-webview` | >=13.15 | canvas | yes |
| `expo-iap` | 5.x (ship **5.0.1**, RealShift's approved pin) | iap, subscribe, canvas | yes |
| `expo-speech-recognition` | >=3.1.3 | speech bridge (canvas) | yes |
| `expo-notifications` | >=0.32 | push | yes |
| `expo-updates` | >=29 | updates, telemetry | yes |
| `expo-device` | >=8 | duo, push (simulator check) | yes |
| `expo-web-browser` | >=15 | canvas with `externalLinks: "sheet"` | yes |

Tested: type-checked against Expo SDK 54 (RN 0.81.5, React 19.1), bundled with
`expo export --platform ios` on SDK 54. FundShift is on SDK 56 and GroundShift on SDK 58:
the peer ranges allow them, but run a bundle of your own app before submitting.

### Native setup per app

`app.json` → `expo`:

```jsonc
{
  "runtimeVersion": { "policy": "appVersion" },       // an OTA never reaches a binary it wasn't built for
  "updates": { "url": "https://u.expo.dev/<project id>" },
  "ios": {
    "supportsTablet": true,                           // the iPad canvas
    // no "buildNumber": EAS owns it (eas.json appVersionSource remote + autoIncrement)
    "infoPlist": { "ITSAppUsesNonExemptEncryption": false }
  },
  "android": { "permissions": ["android.permission.RECORD_AUDIO"], "predictiveBackGestureEnabled": false },
  "plugins": [
    "expo-router",
    "expo-iap",                                        // StoreKit (iap, subscribe)
    "expo-notifications",                              // push
    ["expo-speech-recognition", {                      // speech bridge — always pass product-specific copy
      "microphonePermission": "Allow <Product> to use your microphone for voice input to Hey Shift.",
      "speechRecognitionPermission": "Allow <Product> to recognize your speech for voice input to Hey Shift."
    }],
    ["@allshift/shell", { "productName": "<Product>", "capabilities": ["microphone", "speech", "camera", "photos"] }]
  ]
}
```

Info.plist purpose strings each feature needs (ASC rejects the upload without them —
store-shell standard #6). The canvas reaches the mic + recognizer (Hey Shift, speech
bridge) and WebView file inputs (camera, photo library):

| Capability | Key | Written by |
|---|---|---|
| microphone | `NSMicrophoneUsageDescription` | expo-speech-recognition / expo-audio plugin, else `@allshift/shell` plugin |
| speech | `NSSpeechRecognitionUsageDescription` | expo-speech-recognition plugin, else `@allshift/shell` plugin |
| camera | `NSCameraUsageDescription` | expo-image-picker plugin or infoPlist, else `@allshift/shell` plugin |
| photos | `NSPhotoLibraryUsageDescription` | expo-image-picker plugin or infoPlist, else `@allshift/shell` plugin |
| photosAdd | `NSPhotoLibraryAddUsageDescription` | infoPlist / plugin (opt-in) |
| location | `NSLocationWhenInUseUsageDescription` | expo-location plugin / `@allshift/shell` plugin (opt-in) |

The `@allshift/shell` config plugin (`app.plugin.js`) fills only the strings the app has
NOT set (a specific, hand-written string always wins) and sets
`ITSAppUsesNonExemptEncryption = false`. Gotcha found in the bundle proof:
`expo-speech-recognition` with EMPTY options writes its own generic `$(PRODUCT_NAME)`
strings first, so always give it explicit copy. Purpose strings should name the product
(`review.checkAppConfig` flags ones that don't).

`eas.json`:

```jsonc
{
  "cli": { "appVersionSource": "remote" },
  "build": { "production": { "autoIncrement": true, "channel": "production" } },
  "submit": {
    "production": {
      "ios": { "ascAppId": "<id>", "ascApiKeyPath": "…", "ascApiKeyId": "…", "ascApiKeyIssuerId": "…" },
      // Android submit profile (RealShift 87e2f79): Tyler supplies the Play service-account JSON;
      // the FIRST Play upload of each app is manual in the Play Console, eas submit works after.
      "android": { "serviceAccountKeyPath": "../../secrets/play-service-account.json", "track": "internal" }
    }
  }
}
```

Scripts:

```jsonc
"ota:production": "shift-ota-preflight --branch main && eas update --branch production"
// FundShift: --branch master
```

Check it all from the app's tests:

```ts
import { review } from "@allshift/shell";
import app from "../app.json";
expect(review.checkAppConfig({ expo: app.expo, pkg, eas }, {
  productName: "AgentShift", features: ["canvas", "iap", "speech", "push", "updates", "router"],
  skus: shell.iap!.plans.map((p) => p.sku), bundlePrefixedSkus: true, androidSubmit: true,
})).toEqual([]);
```

---

## 2. `defineShell`

One file per app, `lib/shell.ts`:

```ts
import { defineShell, supabaseAuth } from "@allshift/shell";
import { supabase } from "./supabase";

export const shell = defineShell({
  productName: "AgentShift",
  webBaseUrl: "https://agentshiftapp.com",          // prod origin; canvas host + every /api call
  apiUrlOverride: process.env.EXPO_PUBLIC_API_URL,  // guarded: a release bundle ignores localhost
  shellUaToken: "AgentShiftApp",                    // UA = AgentShiftApp/<app version>
  shellCookie: "as_shell",                          // the web's cookie (recorded for conformance)
  bridgePrefix: "as",                               // as:signout, as:subscribe, as:speech, as:onboarded, __AS_IAP, __AS_SPEECH, __asSpeech
  deepLinkScheme: "agentshift",
  supportEmail: "support@allshiftai.com",
  termsUrl: "https://agentshiftapp.com/terms",
  privacyUrl: "https://agentshiftapp.com/privacy",
  phoneDuo: false,                                  // ship false to a first review
  appHosts: ["www.agentshiftapp.com", "zryulalemnmasyubxzcm.supabase.co"],
  webSession: { signedOutPaths: ["/", /^\/login(\/|$)/, /^\/portal\/login(\/|$)/] },
  theme: { bg: "#0b0910", accent: "#d4a843", onAccent: "#1a1206" },
  iap: {
    verifyPath: "/api/iap/verify",
    statusPath: "/api/iap/status",
    plans: [{ sku: "com.allmanshift.agentshift.solo.monthly", tier: "solo", interval: "month", name: "Solo", blurb: "…" } /* … */],
    planLabels: { trial: "Trial", solo: "Solo", pro: "Pro" /* every tier */ },
    planRank: { trial: 0, solo: 1, pro: 2 /* every tier */ },
  },
  onboarding: { path: "/onboarding", destinations: ["/dashboard"] },
  auth: supabaseAuth(supabase),
});
```

`defineShell` validates everything at once and throws `ShellConfigError` with the whole
list (https URLs, a real support email, Terms + Privacy present, bare hosts, unique SKUs,
a label and rank for every tier, **no price in a plan name or blurb** — prices come from
StoreKit only). The three products' full configs, as tested, are in
`packages/shell/test/products.ts`: copy them into each app's `lib/shell.ts`.

| Field | Default | Notes |
|---|---|---|
| `shellHeader` | `x-shift-shell` | sent on every API call, value = `Platform.OS` |
| `shellParam` | `shell` | `?shell=1` on our pages opened in a browser sheet |
| `webSession.mintPath` | `/api/mobile/web-session` | POST `{ next }` → `{ url }` |
| `webSession.homePath` | `/dashboard` | |
| `webSession.signedOutPaths` | `[/^\/login(\/|$)/]` | landing here re-mints |
| `webSession.mfaPaths` | `[/^\/auth\/mfa(\/|$)/]` | never re-mint here (the token sends 2FA accounts there on purpose) |
| `webSession.remintBudget` | 2 per 60 s | then the error screen, never a loop |
| `externalLinks` | `"system"` | `"sheet"` = expo-web-browser sheet + `?shell=1` on ours |
| `routes.login` / `routes.subscribe` | `/(auth)/login` / `/subscribe` | |
| `paths.telemetry` / `pushToken` / `accountDelete` | `/api/mobile/event` / `/api/mobile/push-token` / `/api/account/delete` | |
| `paths.resetRedirect` | `<api>/auth/callback?next=/update-password` | |
| `sendXAuthToken` | `true` | also send `x-auth-token` |
| `speech.silenceGuard` | `true` | drop < 2-letter transcripts; silent session ends `no-speech` |
| `iap.subscribeHref` | `<p>:subscribe` `tier` or `plan` → `/subscribe?tier=<t>` | override for RealShift's groups |
| `onboarding.message` / `doneNext` | `<p>:onboarded` / homePath | |

---

## 3. Module map

Root entry `@allshift/shell` is **pure** (no React Native, no native modules): it imports in
node, vitest and `@allshift/conformance`. Runtime pieces are subpaths; each pulls only its
own peers (enforced by `test/isolation.test.ts`, which walks the built import graph).

| Import | What | Source (most advanced) | Peers it reaches |
|---|---|---|---|
| `@allshift/shell` | `defineShell`, `resolveApiUrl`, `bridgeNames`, `supabaseAuth`, `shellHeaders`, all canvas rules (`decideNavigation`, `classifyNavigation`, `createRemintBudget`, `parseShellMessage`, `injectedFlagsJs`, `createOnboardingTracker`, `mintOutcome`, `canReuseWebSession`), plan rules, push routing, transcript guard, markdown parser, `review` | see below | none |
| `@allshift/shell/canvas` | `<ShellCanvas shell={shell} />` | composite: RealShift main canvas.tsx (UA, flags, focus reload, Android back f393c3c, onboarding b385a79, build-16 WebView safety, safe area cc77da8), FundShift fix/review (navigation decision, re-mint budget + MFA skip, iframe flags, token read at mint time so an hourly refresh never reloads a live canvas, sheet links), AgentShift build2/mobile (scope-local sign-out, leaving guard, pushed back bar, session reuse, canvas_error telemetry) | webview, router, safe-area, constants, iap (lazy), speech (lazy), web-browser (lazy) |
| `@allshift/shell/iap` | `createIap(shell)` → `ensureStarted`/`startIap`, `iapReady`, `loadPlans`, `buy`, `restore`, `manageSubscriptions`, `fetchPlanStatus`; `iapAvailable`, `PlansLoadError` | RealShift main lib/iap.ts (iapReady from the 11/06 2.1(b) rejection), FundShift fix/review (finish ONLY after a 2xx; 401 keeps the transaction; ensureStarted from any surface), AgentShift (plan status). Memoised per config: one connection, one listener set | expo-iap (lazy) |
| `@allshift/shell/subscribe` | `<SubscribeScreen shell loadCurrent? group? />` | RealShift main subscribe.tsx (approved copy + rules) + AgentShift (server "can't buy here" sentence, status retry, annual toggle that keeps single-interval tiers) + FundShift (org copy, ensureStarted) | expo-iap types, router, safe-area |
| `@allshift/shell/speech` | `createSpeechBridge(shell, post)`, `speechBridgeAvailable` | FundShift fix/review speechBridge.ts (RealShift 11/07 + the `fs:` silence guard), prefix-driven, module looked up lazily | expo-speech-recognition (lazy) |
| `@allshift/shell/account` | `deleteAccount`, `signOut`, `supportMailto`, `requestPasswordReset` | AgentShift build2/mobile lib/account.ts (scope-local, signed-out guard, support email in failure copy) | none (fetch) |
| `@allshift/shell/forgot-password` | `<ForgotPasswordScreen onBack shell? onSend? />` | AgentShift build2/mobile forgot-password.tsx (RealShift's + rate-limit copy, double-submit guard, keyboard/scroll, safe area) | react-native, safe-area |
| `@allshift/shell/push` | `registerForPush`, `usePushTaps({ ready, onTap, clearOnForeground })`, `setForegroundPresentation`, `createReadySignal` | AgentShift build2/mobile push.ts + _layout cold-start handling (clear last response, freshness window), FundShift (foreground clear, shell header on registration) | expo-notifications, expo-constants, expo-device (lazy) |
| `@allshift/shell/push-routing` | `createPushRouter({ tabs })`, `tappedAtMs`, `isFreshTap`, `safePath` | AgentShift build2/mobile pushRouting.ts (iOS seconds vs Android ms, fail-open) | none |
| `@allshift/shell/telemetry` | `createTelemetry(shell)`, `reportMobileEvent`, `bundleInfo`, `bundleLabel` | RealShift / AgentShift telemetry.ts (identical) | expo-constants, expo-updates (lazy) |
| `@allshift/shell/updates` | `applyPendingUpdateAtLaunch()` | RealShift / AgentShift updates.ts (identical) | expo-updates (lazy) |
| `@allshift/shell/duo` | `usesCanvas(shell)`, `isTablet()` | AgentShift lib/duo.ts (the single switch) + FundShift device.ts fallback (isPad / short side ≥ 600) | react-native, expo-device (lazy) |
| `@allshift/shell/markdown` | `<MarkdownText text style />` | RealShift main components/MarkdownText.tsx, split into a pure parser + renderer | react-native |
| `@allshift/shell/review` | `checkAppConfig`, `purposeString`, `PURPOSE_KEYS`, `FEATURE_PLUGINS` | AgentShift reviewConfig.test.ts, generalised | none |
| bin `shift-ota-preflight` | refuses an OTA from a junctioned node_modules, a directory-linked package carrying its own react/react-native, a dirty tree or the wrong branch | RealShift scripts/ota-preflight.mjs (walk-up junction check) + FundShift fix/review 74a5d4c9 (clean tree + release branch) + new linked-package check | node only |
| `app.plugin.js` | the Info.plist config plugin | new | expo/config-plugins |

### The web half of the bridge (unchanged per product)

```
web → app   postMessage {type:"<p>:signout"} | {type:"<p>:subscribe", tier|plan} | {type:"<p>:speech", action, id, …} | {type:"<p>:onboarded", dest?}
app → web   window.__<P>_IAP = true; window.__<P>_SPEECH = true   (before content loads)
            window.__<p>Speech({kind, id, …})                     (speech events)
UA          <Token>/<version>        header  x-shift-shell: ios|android        sheet  ?shell=1
```

Unknown messages with the product's prefix go to `<ShellCanvas onMessage>` so an app can
extend the bridge without forking the canvas.

---

## 4. What stays in each app, and why

- **Route files and navigation shape**: `app/_layout.tsx` (who goes where after sign-in is
  product logic: RealShift owner/contractor/tenant groups, AgentShift's client-portal
  account → `/not-agent`, FundShift's lender/borrower split), `(tabs)`, `(contractor)`,
  `(tenant)`, `(lender)` groups, `index.tsx` (the blank root that owns "/"), login screens.
  The shell gives the pieces (`usePushTaps`, `createIap().ensureStarted`,
  `applyPendingUpdateAtLaunch`, `usesCanvas`); the layout composes them.
- **Native product screens**: tabs, contractor/tenant screens, FundShift's deals/leads/inbox,
  demo stages.
- **`loadCurrent` for the subscribe screen**: where the plan lives is product data (RealShift
  `profiles.subscription_tier` / `contractors.plan`, FundShift `profiles.plan` + billing
  migration fallback). AgentShift uses the built-in `iap.statusPath` loader.
- **FundShift's push URL table** (`routeForPushUrl` → `/deal/<id>`, `/lead/<id>`, `/thread/<id>`):
  it maps to detail screens, not tabs. It keeps its own function; `createPushRouter` is for
  tab-shaped apps. Both feed `usePushTaps`.
- **FundShift page mode** (`?embed=1` + the title bar): passed in through
  `<ShellCanvas header={…} interceptNavigation={…} />`, not built into the canvas.
- **`lib/api.ts`, `lib/supabase.ts`**: keep them, but derive `API_URL` from `shell.apiUrl`
  and headers from `shellHeaders(shell, Platform.OS, token)`.
- **`lib/openWeb.ts`** (authenticated browser-sheet handoff): RealShift and AgentShift
  differ in what `next` the server accepts; a candidate for 0.2 once the web-session `next`
  allowlist is the same everywhere (that's `@allshift/platform`).
- **ShiftCompanion (the native pill + sheet)**: LEFT OUT of 0.1. The pill/sheet UI is the
  same port in all three, but its brain contract is not: RealShift posts to `/api/companion`
  (JSON), AgentShift streams SSE from `/api/shift/chat` (its own frame set, `shiftStream.ts`),
  FundShift posts to `/api/shift`; voice differs too (RealShift/AgentShift expo-av +
  file-system, FundShift expo-audio). Abstracting it now would freeze three different
  contracts behind one prop bag. It becomes shareable once `@allshift/platform` defines ONE
  companion endpoint + stream format (the concierge wiring in `PLATFORM_PLAN`); then it
  ships as `@allshift/shell/companion` with a `brain` adapter. MarkdownText, which it uses,
  is already shared.

---

## 5. Migration guides (file by file)

Order (`PLATFORM_PLAN`): **AgentShift first** (right after build2 merges), **FundShift**
after its fix wave, **RealShift last**. Each migration = one branch, then a NEW binary
(bump `version`), never an OTA onto the current build.

### AgentShift — `C:\Users\tyler\agentshift-mobile` (build2/mobile) · effort: ~half a day

| File | Change |
|---|---|
| `lib/shell.ts` (new) | the AgentShift config from `packages/shell/test/products.ts` |
| `app/canvas.tsx` | → `<ShellCanvas shell={shell} pushed={!usesCanvas(shell) && !onboarding && router.canGoBack()} report={report} onMintResponse={(s, b) => { if (s === 403 && b?.error === "not_agent") { router.replace("/not-agent"); return "handled"; } }} onOnboarded={() => { if (!usesCanvas(shell)) router.dismissTo("/(tabs)"); }} />`. `mode=onboarding` is no longer needed: the tracker sees the wizard the server lands on. |
| `lib/canvasPaths.ts` | delete `isSignedOutPath` / `canReuseWebSession` (shell). Keep `isClientAccount` (product). |
| `lib/iap.ts` | delete; `createIap(shell)`. `startIap()` in `_layout` → `createIap(shell).startIap()`. |
| `app/subscribe.tsx` | → `<SubscribeScreen shell={shell} />` (status loader is built in). The web's `as:subscribe {plan}` still works (`plan` is read as the tier); the screen highlights `?tier=`. |
| `lib/speechBridge.ts` | delete (inside the canvas). |
| `lib/account.ts` | delete; `deleteAccount(shell)`. |
| `app/(auth)/forgot-password.tsx` | → `<ForgotPasswordScreen shell={shell} onBack={() => router.back()} emailPlaceholder="you@brokerage.com" />` |
| `lib/telemetry.ts` | → `export const report = createTelemetry(shell)`; `bundleLabel` from the shell. |
| `lib/updates.ts` | delete; `applyPendingUpdateAtLaunch` from the shell. |
| `lib/push.ts`, `lib/pushRouting.ts` | `registerForPush(shell)`; `createPushRouter` with the table in `test/pushRouting.test.ts`; the cold-start block in `_layout` → `usePushTaps({ ready, onTap })`. The companion's `tabForWebPath` comes from the same router. |
| `lib/duo.ts` | `PHONE_DUO` → `shell.phoneDuo`; `usesCanvas(shell)`. Keep it FALSE for the first review. |
| `components/MarkdownText.tsx` | delete; `@allshift/shell/markdown`. |
| `scripts/ota-preflight.mjs` | delete; `"ota:production": "shift-ota-preflight --branch main && eas update --branch production"` |
| `lib/*.test.ts` | `canvasPaths`/`pushRouting`/`reviewConfig` tests move into the shell (ported there); keep one app test calling `review.checkAppConfig` on the real app.json. |
| `app.json` | add `["@allshift/shell", { productName: "AgentShift" }]` (its strings are already specific; the plugin changes nothing). |

### FundShift — `C:\Users\tyler\lendshift-mobile` (fix/review) · effort: ~1 day

| File | Change |
|---|---|
| `lib/shell.ts` (new) | the FundShift config from `test/products.ts` (`externalLinks: "sheet"`, `routes.login: "/login"`, `paths.pushToken: "/api/push/register-expo"`, `sendXAuthToken: false`). |
| `app/(lender)/canvas.tsx` | → `<ShellCanvas shell={shell} next={embed ? withEmbed(rawNext) : rawNext} header={embed ? <Bar/> : null} safeAreaEdges={["top", "bottom"]} injectIntoFrames interceptNavigation={embedRewrite} onMintResponse={(s, b, { signOut }) => { if (b?.role === "borrower") { signOut(); return "handled"; } }} webViewProps={{ sharedCookiesEnabled: true, thirdPartyCookiesEnabled: true, allowFileAccess: true, setSupportMultipleWindows: false }} />`. Keep `withEmbed` and the embed rewrite (page mode is product UI). |
| `lib/shellRules.ts` | delete everything the shell now owns (hosts, `decideNavigation`, `withShellParam`, `isWebLoginPage`, `createRemintBudget`, `parseShellMessage`, `isMeaningfulTranscript`, `planButton`, `PLAN_RANK`/`PLAN_LABEL`). Keep `currentPlanFrom` as the subscribe screen's `loadCurrent` helper. |
| `tests/shellRules.test.mjs` | the rules are tested in the shell now; keep only `currentPlanFrom` cases. |
| `lib/iap.ts` | delete; `createIap(shell).ensureStarted()` where `ensureIapStarted()` was. |
| `app/subscribe.tsx` | → `<SubscribeScreen shell={shell} loadCurrent={loadFundShiftPlan} />` |
| `lib/speechBridge.ts` | delete. |
| `lib/account.ts` | delete; `deleteAccount(shell)`. Now signs out this device only (was global). |
| `lib/push.ts` | `registerForPush(shell)` replaces `registerForPushNotifications`; `usePushObservers` → `usePushTaps({ ready, onTap: (d) => router.push(routeForPushUrl(d?.url)), clearOnForeground: true })`. Keep `routeForPushUrl`. |
| `lib/device.ts` | `PHONE_DUO` → `shell.phoneDuo`; `usesCanvas(shell)`. Keep `TAB_BAR_HEIGHT`/`LIST_BOTTOM_PAD`. |
| `scripts/ota-preflight.mjs` | delete; `"ota:production": "shift-ota-preflight --branch master && eas update --channel production"`. |
| new | `applyPendingUpdateAtLaunch()` in `_layout` (FundShift had expo-updates but no first-launch apply); `createTelemetry(shell)` needs a `/api/mobile/event` route on the FundShift web (or leave telemetry out). |
| `app/login.tsx` | has no password reset today: add a "Forgot password?" link to a new `app/forgot-password.tsx` that renders `<ForgotPasswordScreen>`. |
| `app.json` | **remove `ios.buildNumber: "30"`** (EAS owns it; `review.checkAppConfig` flags it). Camera/photo purpose strings should name FundShift. |

### RealShift — `C:\Users\tyler\rs-ref\apps\mobile` (main 83a8593) · effort: ~1 day + a careful TestFlight pass

Pure refactor, no behaviour change. Settings that keep it identical are already in the
tested config (`test/products.ts`): `signedOutPaths` with every role's login,
`speech.silenceGuard: false` (the approved bridge has none — turn it on later as its own
reviewed change), `paths.resetRedirect: "https://realshiftapp.com/update-password"`,
`subscribeHref` mapping `tier: "contractor"` to the contractor group, `externalLinks: "system"`.

| File | Change |
|---|---|
| `lib/shell.ts` (new) | the RealShift config. |
| `app/canvas.tsx` | → `<ShellCanvas shell={shell} report={report} />`. Onboarding (next=/onboarding, `rs:onboarded`, destinations), Android back, focus reload, WebView safety are all in the shell. |
| `lib/shellOnboarding.ts` | keep the file (the web test `apps/web/lib/__tests__/onboardingShell.test.ts` imports it) but re-export `ONBOARDING_PATH`/destinations from `shell.onboarding`; `ONBOARDING_CANVAS_HREF` and `loginGreeting` stay. |
| `lib/iap.ts` | delete; plans move into the config with `group: "owner" | "contractor"`. |
| `app/subscribe.tsx` | → `<SubscribeScreen shell={shell} group={role} loadCurrent={() => loadRealShiftPlan(role)} />` where `loadRealShiftPlan` is the existing `refreshCurrent` body (profiles / contractors). Route param `role=` becomes `group=` (the canvas's `subscribeHref` already sends it). |
| `lib/speechBridge.ts` | delete. |
| `lib/account.ts` | delete; `deleteAccount(shell)` (sends the same Bearer + x-auth-token, plus `{confirm:"DELETE"}`). |
| `app/(auth)/forgot-password.tsx` | → `ForgotPasswordScreen` (gains the rate-limit copy and keyboard handling). |
| `lib/telemetry.ts`, `lib/updates.ts` | → shell (event names are strings now; the server allowlist is unchanged). |
| `app/_layout.tsx` | push: `registerForPush(shell)` + `usePushTaps`; keep the role routing. |
| `app/(tabs)/_layout.tsx` | `PHONE_DUO` → `shell.phoneDuo` (true since d730d0b) + `usesCanvas(shell)`. |
| `components/MarkdownText.tsx` | delete; `@allshift/shell/markdown`. |
| `scripts/ota-preflight.mjs` | `"ota:production": "shift-ota-preflight --branch main && eas update --branch production"`, still run ONLY from `C:\Users\tyler\rs-ota`. |

Behaviour that does change, deliberately, and must be checked on TestFlight:
- the canvas sign-out (`rs:signout`, mint 401) signs out **this device only** (was a global
  `signOut()`); the web already ended its own session;
- re-mint on a login landing is **budgeted** (2 a minute, then the error screen with Try
  again / Sign out) instead of unbounded;
- `/auth/mfa` never re-mints (RealShift has no MFA page today: no effect);
- the mic/speech, camera and photo purpose strings are checked by `review.checkAppConfig`.

---

## 6. GroundShift (`C:\Users\tyler\gso-mobile`, Expo 58, fully native)

No WebView canvas and no IAP, so `@allshift/shell/canvas`, `/iap`, `/subscribe` and
`/speech` don't apply. These fit as-is, and none of them reaches react-native-webview,
expo-iap or expo-speech-recognition (`test/isolation.test.ts` enforces it):

| Piece | Import | GroundShift note |
|---|---|---|
| OTA preflight | bin `shift-ota-preflight` | `--branch main` (or `--no-git` in CI) |
| OTA at first launch | `@allshift/shell/updates` | call before hiding the splash |
| Push routing + date normalisation | `@allshift/shell/push-routing` (pure), `@allshift/shell/push` | `tappedAtMs` / `isFreshTap` fix the iOS-seconds trap; `createPushRouter` fits the driver/admin tabs |
| Telemetry | `@allshift/shell/telemetry` | needs `{ apiUrl, auth, paths.telemetry }` only (structural; no `defineShell` needed) |
| Forgot-password | `@allshift/shell/forgot-password` | pass `onSend` (GroundShift has its own auth, not Supabase) |
| Account delete / sign-out | `@allshift/shell/account` | `deleteAccount({ apiUrl, auth, supportEmail, shellHeader, sendXAuthToken, paths })` against GroundShift's own route |
| App Review checklist data | `@allshift/shell/review` | `checkAppConfig(..., { features: ["push", "updates", "router"], capabilities: ["location", "camera"] })` |
| MarkdownText, Duo helper | `/markdown`, `/duo` | optional |

GroundShift's `auth` adapter is three functions over its own JWT store (`getAccessToken`,
`getUserId`, `signOutLocal`).

---

## 7. Tests and gates

`npm run type-check && npm test && npm run build` in `packages/shell`:
- type-check: `src` against the real SDK 54 peer types, and the tests;
- vitest (node): config validation, every canvas rule against all three product configs,
  the ported AgentShift `canvasPaths` / `pushRouting` / `reviewConfig` tests (reviewConfig now
  runs over trimmed RealShift / AgentShift / FundShift app.json fixtures), plan + settle
  rules, markdown, transcript guard, Duo, the config plugin, the preflight on throwaway
  junction / link / git trees, and subpath isolation over the built `dist`;
- build: `tsc` to `dist/` (ESM + `.d.ts`), committed like `@allshift/ui`'s dist. Literal
  `require("expo-iap")`-style calls are kept on purpose: Metro bundles them statically, the
  call itself stays lazy, so a binary without the native module degrades instead of crashing.

Bundle proof (2026-11-28): a scratch SDK 54 app outside the repo consumed the packed
tarball via `file:`, used every subpath (canvas, subscribe, forgot-password, account,
push, push-routing, telemetry, updates, duo, markdown, iap), type-checked, and
`npx expo export --platform ios` produced one Hermes bundle: 1,212 modules, 30 from
`@allshift/shell`, exactly one `react` and one `react-native`, no package bundled twice;
the config plugin wrote the purpose strings in `expo config --type introspect`. With the
package swapped for a directory link, `shift-ota-preflight` refused it.

## 8. Publishing

Version 0.1.0, not published. Tyler publishes with the rest of the family (see
`PLATFORM_PLAN`: one token, or GitHub trusted publishing). The tarball is self-contained
(`dist`, `bin`, `app.plugin.js`, README).
