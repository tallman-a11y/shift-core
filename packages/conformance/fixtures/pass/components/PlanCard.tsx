"use client";
import { useShell } from "@allshift/platform/react";
import { shell } from "@/lib/platform";
export default function PlanCard() {
  const inShell = useShell(shell);
  if (inShell) return <p>That isn’t included in your account.</p>;
  return <a href="/pricing">Upgrade — $29/mo</a>;
}
