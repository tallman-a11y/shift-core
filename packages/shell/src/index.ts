/**
 * @allshift/shell — root entry. PURE ONLY: config, rules, plan logic, push routing,
 * transcript guard, markdown parser, review checklist. No React Native, no native
 * modules, so it imports in node (tests, @allshift/conformance) and in any app.
 *
 * Runtime pieces live on subpaths, each pulling in only its own peers:
 *   @allshift/shell/canvas           ShellCanvas (react-native-webview, expo-router, safe-area)
 *   @allshift/shell/iap              createIap (expo-iap, lazy)
 *   @allshift/shell/subscribe        SubscribeScreen (expo-iap types, expo-router)
 *   @allshift/shell/speech           createSpeechBridge (expo-speech-recognition, lazy)
 *   @allshift/shell/account          deleteAccount, signOut, requestPasswordReset (fetch only)
 *   @allshift/shell/forgot-password  ForgotPasswordScreen (react-native, safe-area)
 *   @allshift/shell/push             registerForPush, usePushTaps (expo-notifications)
 *   @allshift/shell/push-routing     createPushRouter, tappedAtMs, isFreshTap (pure)
 *   @allshift/shell/telemetry        reportMobileEvent, bundleLabel (expo-constants, expo-updates lazy)
 *   @allshift/shell/updates          applyPendingUpdateAtLaunch (expo-updates, lazy)
 *   @allshift/shell/duo              usesCanvas, isTablet (react-native, expo-device lazy)
 *   @allshift/shell/markdown         MarkdownText (react-native)
 *   @allshift/shell/review           checkAppConfig + Info.plist checklist (pure)
 *   bin shift-ota-preflight          refuses an OTA from a junctioned / dirty checkout
 */
export {
  defineShell, resolveApiUrl, bridgeNames, shellUserAgent, ShellConfigError, DEFAULT_THEME,
  type ShellConfig, type ShellConfigInput, type ShellAuth, type ShellTheme, type ShellPlan, type ShellIap,
  type ShellIapInput, type ShellOnboardingInput, type ShellBridgeNames, type PathMatcher,
} from "./config.js";
export { supabaseAuth } from "./auth.js";
export { shellHeaders, shellFetch } from "./http.js";
export * from "./rules.js";
export {
  planButton, sellablePlans, visiblePlans, hasAnnual, settleAction, RENEWAL_TERMS, NO_PLAN,
  type CurrentPlan, type PlanButton, type SettleAction,
} from "./iap/plans.js";
export { PlansLoadError } from "./iap/errors.js";
export { createPushRouter, safePath, tappedAtMs, isFreshTap, type PushTarget, type PushTab, type PushRouterConfig } from "./push/routing.js";
export { isMeaningfulTranscript, speechEventJs } from "./speech/transcript.js";
export { parseMarkdownLite, parseInline, type Block, type Inline } from "./markdown/parse.js";
export { decideCanvasHome, tabletFrom } from "./duo-rules.js";
export * as review from "./review/checklist.js";
