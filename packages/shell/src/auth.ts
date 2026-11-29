/**
 * Adapt a Supabase client to ShellAuth. Structural typing only: @allshift/shell has no
 * dependency on @supabase/supabase-js; any object with this shape works.
 *
 * signOutLocal uses scope "local": the canvas's sign-out and a 401 sign THIS device out,
 * never the user's other devices (AgentShift build2/mobile canvas.tsx, account.ts).
 */
import type { ShellAuth } from "./config.js";

type SupabaseLike = {
  auth: {
    getSession(): Promise<{ data: { session: { access_token?: string | null; user?: { id?: string | null } | null } | null } }>;
    signOut(opts?: { scope?: "global" | "local" | "others" }): Promise<unknown>;
    resetPasswordForEmail?(email: string, opts?: { redirectTo?: string }): Promise<{ error: { message: string } | null }>;
  };
};

export function supabaseAuth(client: SupabaseLike): ShellAuth {
  return {
    async getAccessToken() {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async getUserId() {
      const { data } = await client.auth.getSession();
      return data.session?.user?.id ?? null;
    },
    async signOutLocal() {
      await client.auth.signOut({ scope: "local" }).catch(() => undefined);
    },
    async resetPassword(email, redirectTo) {
      if (!client.auth.resetPasswordForEmail) return { error: "Password reset isn't available." };
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      return { error: error?.message ?? null };
    },
  };
}
