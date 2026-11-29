/**
 * Mobile diagnostics → POST paths.telemetry (default /api/mobile/event) →
 * audit_events ("mobile.<event>").
 *
 * Every launch records which OTA update is actually running and how the app was opened
 * ("which bundle is running" is the first question on every mobile bug — RealShift
 * 9/27). Fire-and-forget: diagnostics never block or break the app, and nothing is sent
 * without a signed-in session. The server allowlists event names: add one here, add it there.
 *
 * Source: RealShift main / AgentShift build2/mobile lib/telemetry.ts (identical; the event
 * union is now a string so each product keeps its own allowlist).
 * Imports expo-constants + expo-updates (lazily) only.
 */
import Constants from "expo-constants";
import { Platform } from "react-native";
import { formatBundleLabel } from "./telemetry-label.js";

export { formatBundleLabel };

const JS_START = Date.now();

type UpdatesLike = {
  updateId?: string | null;
  createdAt?: Date | null;
  isEmbeddedLaunch?: boolean;
  channel?: string | null;
  runtimeVersion?: string | null;
};

function updates(): UpdatesLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-updates") as UpdatesLike;
  } catch {
    return null;
  }
}

export function bundleInfo(): Record<string, unknown> {
  const U = updates();
  return {
    appVersion: Constants.expoConfig?.version ?? null,
    updateId: U?.updateId ?? null,
    updateCreatedAt: U?.createdAt ? U.createdAt.toISOString() : null,
    isEmbeddedLaunch: U?.isEmbeddedLaunch ?? null,
    channel: U?.channel ?? null,
    runtimeVersion: U?.runtimeVersion ?? null,
    platform: Platform.OS,
    platformVersion: String(Platform.Version),
    msSinceJsStart: Date.now() - JS_START,
  };
}

export function bundleLabel(): string {
  const U = updates();
  return formatBundleLabel(Constants.expoConfig?.version, U?.updateId, U?.isEmbeddedLaunch ?? true, U?.createdAt);
}

export type TelemetryShell = {
  apiUrl: string;
  auth: { getAccessToken(): Promise<string | null> };
  shellHeader?: string;
  paths: { telemetry: string };
};

export function reportMobileEvent(shell: TelemetryShell, event: string, meta: Record<string, unknown> = {}): void {
  void (async () => {
    try {
      const token = await shell.auth.getAccessToken().catch(() => null);
      if (!token) return;
      await fetch(`${shell.apiUrl}${shell.paths.telemetry}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          [shell.shellHeader ?? "x-shift-shell"]: Platform.OS,
        },
        body: JSON.stringify({ event, meta: { ...bundleInfo(), ...meta } }),
      });
    } catch {
      /* diagnostics never break the app */
    }
  })();
}

/** Bind once: `export const report = createTelemetry(shell)` → `report("launch", {...})`. */
export function createTelemetry(shell: TelemetryShell) {
  return (event: string, meta: Record<string, unknown> = {}) => reportMobileEvent(shell, event, meta);
}
