"use client";
import { bridges } from "@/lib/platform";
export default function SignOutButton({ supabase }: { supabase: { auth: { signOut(): Promise<unknown> } } }) {
  return <button onClick={() => bridges.signOutEverywhere(supabase)}>Sign out</button>;
}
