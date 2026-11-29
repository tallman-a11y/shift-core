import { PlatformConfig } from './config.js';
export { AppleInterval, AppleProductConfig, PlatformConfigError, PlatformConfigInput, ShellNames, StripeConflictPolicy, definePlatform, planRank, shellNames, validatePlatformConfig } from './config.js';
import { Shell } from './shell.js';
export { createShell, isAndroidWebViewUA, isAppleWebViewUA, shellAppRule } from './shell.js';
export { ACCESS_PAUSED, AccessReason, NOT_INCLUDED, PURCHASE_BLOCK_MESSAGE, SHELL_FORBIDDEN_WORDS, ShellCopy, ShellCopyOptions, TrialMilestone, createShellCopy, trialNotification } from './shell-copy.js';
import { Bridges } from './bridges.js';
export { PLAN_REQUIRED_EVENT, RNWebViewBridge, SignOutClient, createBridges, postToApp, webViewBridge } from './bridges.js';
import { NativeSpeech } from './speech.js';
export { NativeErrorEvent, NativeResultEvent, NativeSpeechEvent, SpeechEngine, SpeechRecognitionLike, chooseSpeechEngine, cleanTranscript, createNativeSpeech, preferServerRecognition, shouldTranscribe } from './speech.js';
import { BotSignals } from './bot.js';
export { SERVER_BOT_UA, UA_BOT, createBotSignals, isBotUserAgent, isClientHangup } from './bot.js';
import { ClientErrorPayload } from './errors.js';
export { ClientErrorReporterOptions, clientReportLevel, clip, createClientErrorReporter, readClientErrorBody } from './errors.js';
export { MemoryWindow, RateLimitBackend, RateLimitOptions, RateLimitResult, RateLimiter, RateLimiterOptions, clientIp, createMemoryWindow, createRateLimiter, getRateLimitKey, rateLimitHeaders, rateLimitResponse, routeOf, upstashBackend, upstashFromEnv } from './rate-limit.js';
export { CronAlert, CronAlertSink, createCronGuard, isAuthorizedCron, requireCron, timingSafeEqualString } from './cron.js';
export { BlockRow, MAX_REPORT_DETAILS, MAX_REPORT_EXCERPT, REPORT_PROMISE, REPORT_REASONS, REPORT_REVIEW_HOURS, ReportReasonId, canPost, canReport, cleanReportReason, moderationRecipients, reportEmail, reportExcerpt, threadState, visibleMessages } from './moderation.js';
export { ForeignPathError, assertOwnedPath, ownsAllStoragePaths, ownsStoragePath } from './storage.js';
export { isAllowedHost, isExternalUrl, publicBaseUrl, publicUrl, safeNext } from './hosts.js';
export { ActivationDecision, AuthDeps, AuthResult, AuthUser, EMAIL_PROVING_METHODS, SeatForActivation, authMethodsOf, bearerToken, escapeLikePattern, resolveAuthedUser, seatActivation, sessionProvesEmail } from './auth.js';
export { DEMO_PAYMENTS_MESSAGE, RowReader, canvasPersistence, demoPaymentsBlocked, isThrowawayDemo } from './demo.js';
export { APPLE_BILLED_MESSAGE, SHELL_CHECKOUT_MESSAGE, appleBilledRefusal, shellCheckoutRefusal } from './checkout.js';
export { DataCoverageInput, REDACTED, REDACTED_COLUMNS, checkDataCoverage, redactRow } from './privacy.js';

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
