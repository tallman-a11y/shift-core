/**
 * The Duo decision: is the web canvas this device's home?
 *
 * Tablets always get the canvas (four windows). Phones get it too when PHONE_DUO is on
 * (two stacked windows, @allshift/ui 0.6.0+). Ship phoneDuo = FALSE to a first App Review:
 * RealShift build 23 (rs-ref 9f5e842, approved 2026-11-24) had PHONE_DUO = false, so
 * iPhone reviewers saw the native tabs; d730d0b flipped it in the post-approval OTA. Never
 * flip it before approval — the reviewer's build takes OTAs too.
 *
 * Tablet detection, most robust first: expo-device's deviceType (RealShift / AgentShift),
 * then iOS Platform.isPad, then the short screen side >= 600 on Android (FundShift
 * lib/device.ts). expo-device is optional.
 */
import { Dimensions, Platform } from "react-native";

import { decideCanvasHome, tabletFrom } from "./duo-rules.js";
export { decideCanvasHome, tabletFrom };

function expoDeviceType(): "tablet" | "phone" | "other" | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Device = require("expo-device") as typeof import("expo-device");
    if (Device.deviceType == null || Device.deviceType === Device.DeviceType.UNKNOWN) return null;
    if (Device.deviceType === Device.DeviceType.TABLET) return "tablet";
    if (Device.deviceType === Device.DeviceType.PHONE) return "phone";
    return "other";
  } catch {
    return null;
  }
}

export function isTablet(): boolean {
  const { width, height } = Dimensions.get("window");
  return tabletFrom({
    os: Platform.OS,
    isPad: (Platform as { isPad?: boolean }).isPad,
    width,
    height,
    deviceType: expoDeviceType(),
  });
}

/** THE single switch: every caller (root layout, tabs layout, push routing) goes through this. */
export function usesCanvas(shell: { phoneDuo: boolean }): boolean {
  return decideCanvasHome(shell.phoneDuo, isTablet());
}
