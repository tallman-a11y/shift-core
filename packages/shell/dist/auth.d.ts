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
        getSession(): Promise<{
            data: {
                session: {
                    access_token?: string | null;
                    user?: {
                        id?: string | null;
                    } | null;
                } | null;
            };
        }>;
        signOut(opts?: {
            scope?: "global" | "local" | "others";
        }): Promise<unknown>;
        resetPasswordForEmail?(email: string, opts?: {
            redirectTo?: string;
        }): Promise<{
            error: {
                message: string;
            } | null;
        }>;
    };
};
export declare function supabaseAuth(client: SupabaseLike): ShellAuth;
export {};
