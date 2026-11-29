import { PlatformConfig } from './config.cjs';
export { AppleInterval, AppleProductConfig, PlatformConfigError, PlatformConfigInput, ShellNames, StripeConflictPolicy, definePlatform, planRank, shellNames, validatePlatformConfig } from './config.cjs';
import { Shell } from './shell.cjs';
export { createShell, isAndroidWebViewUA, isAppleWebViewUA, shellAppRule } from './shell.cjs';
export { ACCESS_PAUSED, AccessReason, NOT_INCLUDED, PURCHASE_BLOCK_MESSAGE, SHELL_FORBIDDEN_WORDS, ShellCopy, ShellCopyOptions, TrialMilestone, createShellCopy, trialNotification } from './shell-copy.cjs';
import { Bridges } from './bridges.cjs';
export { PLAN_REQUIRED_EVENT, RNWebViewBridge, SignOutClient, createBridges, postToApp, webViewBridge } from './bridges.cjs';
import { NativeSpeech } from './speech.cjs';
export { NativeErrorEvent, NativeResultEvent, NativeSpeechEvent, SpeechEngine, SpeechRecognitionLike, chooseSpeechEngine, cleanTranscript, createNativeSpeech, preferServerRecognition, shouldTranscribe } from './speech.cjs';
import { BotSignals } from './bot.cjs';
export { SERVER_BOT_UA, UA_BOT, createBotSignals, isBotUserAgent, isClientHangup } from './bot.cjs';
import { ClientErrorPayload } from './errors.cjs';
export { ClientErrorReporterOptions, clientReportLevel, clip, createClientErrorReporter, readClientErrorBody } from './errors.cjs';
export { MemoryWindow, RateLimitBackend, RateLimitOptions, RateLimitResult, RateLimiter, RateLimiterOptions, clientIp, createMemoryWindow, createRateLimiter, getRateLimitKey, rateLimitHeaders, rateLimitResponse, routeOf, upstashBackend, upstashFromEnv } from './rate-limit.cjs';
export { CronAlert, CronAlertSink, createCronGuard, isAuthorizedCron, requireCron, timingSafeEqualString } from './cron.cjs';
export { BlockRow, MAX_REPORT_DETAILS, MAX_REPORT_EXCERPT, REPORT_PROMISE, REPORT_REASONS, REPORT_REVIEW_HOURS, ReportReasonId, canPost, canReport, cleanReportReason, moderationRecipients, reportEmail, reportExcerpt, threadState, visibleMessages } from './moderation.cjs';
export { ForeignPathError, assertOwnedPath, ownsAllStoragePaths, ownsStoragePath } from './storage.cjs';
export { isAllowedHost, isExternalUrl, publicBaseUrl, publicUrl, safeNext } from './hosts.cjs';
export { ActivationDecision, AuthDeps, AuthResult, AuthUser, EMAIL_PROVING_METHODS, SeatForActivation, authMethodsOf, bearerToken, escapeLikePattern, resolveAuthedUser, seatActivation, sessionProvesEmail } from './auth.cjs';
export { DEMO_PAYMENTS_MESSAGE, RowReader, canvasPersistence, demoPaymentsBlocked, isThrowawayDemo } from './demo.cjs';
export { APPLE_BILLED_MESSAGE, SHELL_CHECKOUT_MESSAGE, appleBilledRefusal, shellCheckoutRefusal } from './checkout.cjs';
export { DataCoverageInput, REDACTED, REDACTED_COLUMNS, checkDataCoverage, redactRow } from './privacy.cjs';

/**
 * @allshift/platform — the Shift family's shared web platform.
 *
 * The root entry re-exports the framework-free, client-safe modules. Server-only and
 * framework-bound modules have their own subpaths and are NOT re-exported here:
 *   @allshift/platform/iap    (node:crypto — Apple JWS verification)
 *   @allshift/platform/next   (next/headers)
 *   @allshift/platform/react  ("use client" hooks)
 * Prefer the subpaths everywhere (`@allshift/platform/shell`, `/rate-limit`, …) so each
 * bundle carries only what it uses. See docs/PLATFORM.md for the module map.
 */

interface ClientPlatform {
    config: PlatformConfig;
    shell: Shell;
    bridges: Bridges;
    speech: NativeSpeech;
    bot: BotSignals;
    reportClientError: (payload: ClientErrorPayload) => void;
}
/**
 * Everything a product's client code needs, wired from one config. A product keeps ONE
 * module (e.g. lib/platform.ts) that calls definePlatform + createClientPlatform and
 * re-exports the pieces under its old names, so a migration is import swaps.
 */
declare function createClientPlatform(config: PlatformConfig, opts?: {
    reportEnabled?: () => boolean;
}): ClientPlatform;

export { BotSignals, Bridges, ClientErrorPayload, type ClientPlatform, NativeSpeech, PlatformConfig, Shell, createClientPlatform };
