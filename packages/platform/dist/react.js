"use client";

// src/react.ts
import { useSyncExternalStore } from "react";
var subscribe = () => () => {
};
var no = () => false;
function useShell(shell) {
  return useSyncExternalStore(subscribe, shell.detectShellClient, no);
}
function useNativeIap(bridges) {
  return useSyncExternalStore(subscribe, bridges.nativeIapAvailable, no);
}
function useNativeSpeech(speech) {
  return useSyncExternalStore(subscribe, speech.available, no);
}
export {
  useNativeIap,
  useNativeSpeech,
  useShell
};
