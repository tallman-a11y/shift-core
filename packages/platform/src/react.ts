/**
 * React hooks (client components). Built with a "use client" banner.
 *
 * Source: RealShift apps/web/lib/useShell.ts + lib/nativeIap.ts useNativeIap, AgentShift
 * native-iap.ts. useSyncExternalStore with a server snapshot of `false`, so SSR markup
 * matches the browser's first paint; the shell stamps <html data-shell> pre-hydration,
 * so the client snapshot is already correct on the shell's first render.
 */
import { useSyncExternalStore } from "react";
import type { Shell } from "./shell";
import type { Bridges } from "./bridges";
import type { NativeSpeech } from "./speech";

const subscribe = () => () => {};
const no = () => false;

/** True inside the iOS/Android store shell (commerce-free render). False on the server and in every browser. */
export function useShell(shell: Pick<Shell, "detectShellClient">): boolean {
  return useSyncExternalStore(subscribe, shell.detectShellClient, no);
}

/** True inside an iOS app binary that offers StoreKit purchases, once hydrated. */
export function useNativeIap(bridges: Pick<Bridges, "nativeIapAvailable">): boolean {
  return useSyncExternalStore(subscribe, bridges.nativeIapAvailable, no);
}

/** True when the app's native recognizer is usable from this page. */
export function useNativeSpeech(speech: Pick<NativeSpeech, "available">): boolean {
  return useSyncExternalStore(subscribe, speech.available, no);
}
