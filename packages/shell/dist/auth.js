export function supabaseAuth(client) {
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
            if (!client.auth.resetPasswordForEmail)
                return { error: "Password reset isn't available." };
            const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
            return { error: error?.message ?? null };
        },
    };
}
