"use client";
export default function Menu({ supabase }: { supabase: { auth: { signOut(): Promise<unknown> } } }) {
  return <button onClick={() => supabase.auth.signOut()}>Sign out</button>;
}
