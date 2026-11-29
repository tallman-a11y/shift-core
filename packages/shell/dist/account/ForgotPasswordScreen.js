import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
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
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DEFAULT_THEME } from "../config.js";
import { requestPasswordReset } from "./account.js";
export function ForgotPasswordScreen({ onBack, shell, onSend, productName, theme, emailPlaceholder }) {
    const C = { ...DEFAULT_THEME, ...(shell?.theme ?? {}), ...(theme ?? {}) };
    const name = productName ?? shell?.productName ?? "your";
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [sent, setSent] = useState(false);
    const [error, setError] = useState("");
    const s = styles(C);
    async function handleReset() {
        const e = email.trim().toLowerCase();
        if (!e || loading)
            return;
        setLoading(true);
        setError("");
        let err = null;
        if (onSend)
            err = await onSend(e).catch((x) => (x instanceof Error ? x.message : String(x)));
        else if (shell) {
            const r = await requestPasswordReset(shell, e);
            err = r.ok ? null : r.error;
        }
        else
            err = "Password reset isn't available in this app.";
        setLoading(false);
        if (err) {
            setError(err);
            return;
        }
        setSent(true);
    }
    return (_jsx(SafeAreaView, { style: s.root, edges: ["top", "bottom"], children: _jsx(KeyboardAvoidingView, { style: { flex: 1 }, behavior: Platform.OS === "ios" ? "padding" : undefined, children: _jsxs(ScrollView, { contentContainerStyle: s.inner, keyboardShouldPersistTaps: "handled", children: [_jsx(Pressable, { onPress: onBack, style: s.back, hitSlop: 10, accessibilityRole: "button", children: _jsx(Text, { style: s.backText, children: "\u2039 Back to sign in" }) }), _jsxs(Text, { style: s.title, children: [_jsx(Text, { style: { color: C.text }, children: "Reset " }), _jsx(Text, { style: { color: C.accent }, children: "password" })] }), _jsxs(Text, { style: s.subtitle, children: ["Enter the email on your ", name === "your" ? "" : `${name} `, "account and we'll send a link to set a new password."] }), sent ? (_jsxs(View, { style: s.card, children: [_jsx(Text, { style: s.successTitle, children: "Check your email" }), _jsxs(Text, { style: s.successBody, children: ["If there is an account for ", email.trim(), ", a reset link is on its way. It expires in an hour. Set your new password from the link, then sign in here."] }), _jsx(Pressable, { style: s.btn, onPress: onBack, children: _jsx(Text, { style: s.btnText, children: "Back to sign in" }) })] })) : (_jsxs(View, { style: s.card, children: [_jsx(Text, { style: s.label, children: "Email" }), _jsx(TextInput, { style: s.input, value: email, onChangeText: setEmail, placeholder: emailPlaceholder ?? "you@example.com", placeholderTextColor: C.textMuted, keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, autoComplete: "email", textContentType: "emailAddress", returnKeyType: "send", onSubmitEditing: () => void handleReset() }), error ? _jsx(Text, { style: s.error, children: error }) : null, _jsx(Pressable, { style: [s.btn, (loading || !email.trim()) && s.btnDisabled], onPress: () => void handleReset(), disabled: loading || !email.trim(), children: loading ? _jsx(ActivityIndicator, { color: C.onAccent }) : _jsx(Text, { style: s.btnText, children: "Send reset link" }) })] }))] }) }) }));
}
export default ForgotPasswordScreen;
const styles = (C) => StyleSheet.create({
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
