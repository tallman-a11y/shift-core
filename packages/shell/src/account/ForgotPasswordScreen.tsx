/**
 * Reset a password without leaving the app. The email link lands on the web the same
 * way the web's own reset page sends it (default `/auth/callback?next=/update-password`,
 * config paths.resetRedirect); the user then signs in here with the new password.
 *
 * Source: AgentShift build2/mobile app/(auth)/forgot-password.tsx (RealShift's, plus the
 * rate-limit copy, the double-submit guard, ScrollView + keyboard handling, safe area).
 * Uses only react-native + react-native-safe-area-context: GroundShift can mount it too
 * by passing its own `onSend`.
 */
import { useState } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ShellTheme } from "../config.js";
import { DEFAULT_THEME } from "../config.js";
import { requestPasswordReset } from "./account.js";
import type { ShellConfig } from "../config.js";

export type ForgotPasswordProps = {
  /** Back to the sign-in screen (router.back()). */
  onBack: () => void;
  /** The shell config (auth.resetPassword + paths.resetRedirect + theme + productName). */
  shell?: Pick<ShellConfig, "auth" | "paths" | "theme" | "productName">;
  /** Or a custom sender (an app without Supabase). Returns an error message or null. */
  onSend?: (email: string) => Promise<string | null>;
  productName?: string;
  theme?: Partial<ShellTheme>;
  emailPlaceholder?: string;
};

export function ForgotPasswordScreen({ onBack, shell, onSend, productName, theme, emailPlaceholder }: ForgotPasswordProps) {
  const C = { ...DEFAULT_THEME, ...(shell?.theme ?? {}), ...(theme ?? {}) };
  const name = productName ?? shell?.productName ?? "your";
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const s = styles(C);

  async function handleReset() {
    const e = email.trim().toLowerCase();
    if (!e || loading) return;
    setLoading(true);
    setError("");
    let err: string | null = null;
    if (onSend) err = await onSend(e).catch((x: unknown) => (x instanceof Error ? x.message : String(x)));
    else if (shell) {
      const r = await requestPasswordReset(shell, e);
      err = r.ok ? null : r.error;
    } else err = "Password reset isn't available in this app.";
    setLoading(false);
    if (err) { setError(err); return; }
    setSent(true);
  }

  return (
    <SafeAreaView style={s.root} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled">
          <Pressable onPress={onBack} style={s.back} hitSlop={10} accessibilityRole="button">
            <Text style={s.backText}>‹ Back to sign in</Text>
          </Pressable>

          <Text style={s.title}>
            <Text style={{ color: C.text }}>Reset </Text>
            <Text style={{ color: C.accent }}>password</Text>
          </Text>
          <Text style={s.subtitle}>
            Enter the email on your {name === "your" ? "" : `${name} `}account and we&apos;ll send a link to set a new password.
          </Text>

          {sent ? (
            <View style={s.card}>
              <Text style={s.successTitle}>Check your email</Text>
              <Text style={s.successBody}>
                If there is an account for {email.trim()}, a reset link is on its way. It expires in an hour. Set your new password from the link, then sign in here.
              </Text>
              <Pressable style={s.btn} onPress={onBack}>
                <Text style={s.btnText}>Back to sign in</Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.card}>
              <Text style={s.label}>Email</Text>
              <TextInput
                style={s.input}
                value={email}
                onChangeText={setEmail}
                placeholder={emailPlaceholder ?? "you@example.com"}
                placeholderTextColor={C.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={() => void handleReset()}
              />
              {error ? <Text style={s.error}>{error}</Text> : null}
              <Pressable
                style={[s.btn, (loading || !email.trim()) && s.btnDisabled]}
                onPress={() => void handleReset()}
                disabled={loading || !email.trim()}
              >
                {loading ? <ActivityIndicator color={C.onAccent} /> : <Text style={s.btnText}>Send reset link</Text>}
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default ForgotPasswordScreen;

const styles = (C: ShellTheme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    inner: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 16, paddingBottom: 32, maxWidth: 520, width: "100%", alignSelf: "center" },
    back: { marginBottom: 28, alignSelf: "flex-start" },
    backText: { fontSize: 15, color: C.accent, fontWeight: "600" },
    title: { fontSize: 30, fontWeight: "800", letterSpacing: -0.5, marginBottom: 8 },
    subtitle: { fontSize: 14, color: C.textMuted, marginBottom: 24, lineHeight: 20 },
    card: { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 18, gap: 6 },
    label: { color: C.textMuted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8 },
    input: {
      marginTop: 6, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 12,
      paddingHorizontal: 14, paddingVertical: 12, color: C.text, fontSize: 16,
    },
    error: { color: C.danger, fontSize: 13, marginTop: 6 },
    btn: { marginTop: 16, backgroundColor: C.accent, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
    btnDisabled: { opacity: 0.5 },
    btnText: { color: C.onAccent, fontWeight: "800", fontSize: 16 },
    successTitle: { fontSize: 18, fontWeight: "800", color: C.text },
    successBody: { fontSize: 14, color: C.textMuted, lineHeight: 20 },
  });
