/**
 * Native push (Expo), the runtime half.
 *
 * registerForPush: permission → Expo token → POST paths.pushToken with the Bearer and the
 * shell header. No-ops on simulators and on denied permission; never throws. A TODO
 * placeholder project id is never sent to Expo's push service.
 *
 * usePushTaps: notification taps → onTap(data), and the cold-start "last response":
 * routed once auth/home settled (`ready`), CLEARED so iOS stops replaying it on later
 * launches, and dropped when older than the freshness window (fail-open, iOS seconds vs
 * Android milliseconds normalised). Optionally clears delivered notifications + the badge
 * whenever the app foregrounds (FundShift usePushObservers).
 *
 * Sources: AgentShift build2/mobile lib/push.ts + app/_layout.tsx (cold-start handling),
 * FundShift fix/review lib/push.ts (foreground cleanup, shell header on registration).
 * Imports expo-notifications, expo-device and expo-constants only: no WebView, no IAP.
 */
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { isFreshTap } from "./routing.js";

export type PushShell = {
  apiUrl: string;
  auth: { getAccessToken(): Promise<string | null> };
  shellHeader?: string;
  paths: { pushToken: string };
};

let handlerSet = false;

/** Foreground presentation: banner + list entry, default sound, never the badge (nothing clears it). */
export function setForegroundPresentation(): void {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function isPhysicalDevice(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Device = require("expo-device") as typeof import("expo-device");
    return Device.isDevice;
  } catch {
    return true; // expo-device not installed: let the token call decide
  }
}

export type RegisterResult = { ok: boolean; status?: number; reason?: "simulator" | "denied" | "no-token" | "signed-out" | "error" };

export async function registerForPush(shell: PushShell, opts: { token?: string | null } = {}): Promise<RegisterResult> {
  if (!isPhysicalDevice()) return { ok: false, reason: "simulator" };
  try {
    const access = opts.token !== undefined ? opts.token : await shell.auth.getAccessToken().catch(() => null);
    if (!access) return { ok: false, reason: "signed-out" };
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== "granted") finalStatus = (await Notifications.requestPermissionsAsync()).status;
    if (finalStatus !== "granted") return { ok: false, reason: "denied" };

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Default",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const valid = projectId && !projectId.startsWith("TODO") ? projectId : undefined;
    const tokenData = await Notifications.getExpoPushTokenAsync(valid ? { projectId: valid } : undefined);
    const token = tokenData.data;
    if (!token) return { ok: false, reason: "no-token" };

    const res = await fetch(`${shell.apiUrl}${shell.paths.pushToken}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${access}`,
        [shell.shellHeader ?? "x-shift-shell"]: Platform.OS,
      },
      body: JSON.stringify({ token, platform: Platform.OS }),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, reason: "error" }; // best-effort: push is never load-bearing
  }
}

export type PushTapsOptions = {
  /** Resolves once the home redirect settled; taps wait for it so a cold-start replace() can't clobber them. */
  ready: Promise<void>;
  onTap: (data: Record<string, unknown> | undefined) => void;
  /** Clear delivered notifications + the badge whenever the app foregrounds. Default false. */
  clearOnForeground?: boolean;
  /** Cold-start freshness window. Default 5 minutes. */
  freshMs?: number;
};

export function usePushTaps({ ready, onTap, clearOnForeground = false, freshMs }: PushTapsOptions): void {
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const readyRef = useRef(ready);
  readyRef.current = ready;

  useEffect(() => {
    const route = async (data: Record<string, unknown> | undefined) => {
      await readyRef.current;
      tapRef.current(data);
    };
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      void route(response.notification.request.content.data as Record<string, unknown>);
    });
    // Cold start: the tap that LAUNCHED the app fired before this listener attached.
    Notifications.getLastNotificationResponseAsync()
      .then(async (response) => {
        if (!response) return;
        const fresh = isFreshTap(response.notification?.date, Date.now(), freshMs);
        await Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
        if (!fresh) return;
        await route(response.notification?.request?.content?.data as Record<string, unknown> | undefined);
      })
      .catch(() => undefined);
    return () => sub.remove();
  }, [freshMs]);

  useEffect(() => {
    if (!clearOnForeground) return;
    const clear = () => {
      Notifications.dismissAllNotificationsAsync().catch(() => undefined);
      Notifications.setBadgeCountAsync(0).catch(() => undefined);
    };
    clear();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") clear(); });
    return () => sub.remove();
  }, [clearOnForeground]);
}

/** A promise you resolve once the home redirect settled (pass `.promise` as usePushTaps `ready`). */
export function createReadySignal(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}
