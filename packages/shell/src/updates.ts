/**
 * Apply a pending OTA update on the FIRST launch, not the second.
 *
 * expo-updates' default (checkAutomatically ON_LOAD, fallbackToCacheTimeout 0) launches
 * the cached bundle and downloads the new one in the background for the *next* cold start.
 * On iOS, where apps are rarely killed, that can be days away (RealShift 9/27: four
 * routing fixes, still "seeing the flash").
 *
 * Runs while the splash is still up: check (short cap), download (longer cap, only when
 * something is available), then reload into the new bundle. Any timeout or error falls
 * through to a normal launch. Never runs in dev or when updates are disabled.
 *
 * Source: RealShift main / AgentShift build2/mobile lib/updates.ts (identical). The caps
 * are now parameters; expo-updates loads lazily so an app without it just launches.
 */
type UpdatesModule = typeof import("expo-updates");

declare const __DEV__: boolean | undefined;

import { shouldReload, withCap } from "./updates-rules.js";

export { shouldReload, withCap };

export async function applyPendingUpdateAtLaunch(opts: { checkMs?: number; fetchMs?: number } = {}): Promise<void> {
  if (typeof __DEV__ !== "undefined" && __DEV__) return;
  let Updates: UpdatesModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Updates = require("expo-updates") as UpdatesModule;
  } catch {
    return;
  }
  if (!Updates.isEnabled) return;
  try {
    const check = await withCap(Updates.checkForUpdateAsync(), opts.checkMs ?? 3000);
    if (!check || !check.isAvailable) return;
    const fetched = await withCap(Updates.fetchUpdateAsync(), opts.fetchMs ?? 8000);
    if (shouldReload(fetched, Updates.updateId)) await Updates.reloadAsync();
  } catch {
    /* fall through to a normal launch */
  }
}
