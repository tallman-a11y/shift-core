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
export * from "./config";
export * from "./shell";
export * from "./shell-copy";
export * from "./bridges";
export * from "./speech";
export * from "./bot";
export * from "./errors";
export * from "./rate-limit";
export * from "./cron";
export * from "./moderation";
export * from "./storage";
export * from "./hosts";
export * from "./auth";
export * from "./demo";
export * from "./checkout";
export * from "./privacy";

import type { PlatformConfig } from "./config";
import { createShell, type Shell } from "./shell";
import { createBridges, type Bridges } from "./bridges";
import { createNativeSpeech, type NativeSpeech } from "./speech";
import { createBotSignals, type BotSignals } from "./bot";
import { createClientErrorReporter, type ClientErrorPayload } from "./errors";

export interface ClientPlatform {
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
export function createClientPlatform(config: PlatformConfig, opts: { reportEnabled?: () => boolean } = {}): ClientPlatform {
  const shell = createShell(config);
  const bot = createBotSignals({ isShell: shell.detectShellClient });
  return {
    config,
    shell,
    bridges: createBridges(config),
    speech: createNativeSpeech(config),
    bot,
    reportClientError: createClientErrorReporter({ endpoint: config.errors.endpoint, signals: bot, enabled: opts.reportEnabled }),
  };
}
