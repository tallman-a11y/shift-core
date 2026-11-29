/**
 * Subscriptions through Apple In-App Purchase (App Review 3.1.1 / 3.1.2). Opened from any
 * "See plans" prompt in the canvas (<p>:subscribe → shell.iap.subscribeHref) and from the
 * app's account screen.
 *
 * The approved rules (RealShift main app/subscribe.tsx, approved 11/24), kept exactly:
 * prices come from StoreKit only; a plan the App Store didn't return is hidden; a plan
 * billed elsewhere is never sold again; a load failure says why and offers Try again;
 * Restore Purchases is always here; Manage Subscription for Apple-billed accounts; the
 * auto-renewal terms + Terms of Use + Privacy Policy links sit under the plans.
 * Added from the siblings: the server's "can't buy here" sentence and the status-error
 * retry (AgentShift build2/mobile), org-managed copy and ensureStarted on mount (FundShift
 * fix/review), the Monthly / Annual toggle that keeps single-interval tiers (AgentShift).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, DeviceEventEmitter, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ProductSubscription } from "expo-iap";
import type { ShellConfig, ShellPlan, ShellTheme } from "../config.js";
import { createIap, iapAvailable, type IapEvent } from "./iap.js";
import { PlansLoadError } from "./errors.js";
import { NO_PLAN, RENEWAL_TERMS, hasAnnual, planButton, sellablePlans, visiblePlans, type CurrentPlan } from "./plans.js";

export type SubscribeScreenProps = {
  shell: ShellConfig;
  /**
   * The account's current plan. Default: iap.statusPath (AgentShift) when configured.
   * Return null when the account couldn't be checked (shows "Couldn't reach …" + Try again).
   */
  loadCurrent?: () => Promise<CurrentPlan | null>;
  /** Plan group to show (RealShift "owner" | "contractor"). Default: the `group` search param, else all plans. */
  group?: string | null;
  /** Header title. Default iap.title. */
  title?: string;
};

export function SubscribeScreen({ shell, loadCurrent, group, title }: SubscribeScreenProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{ tier?: string; plan?: string; group?: string }>();
  const cfg = shell.iap;
  const api = createIap(shell);
  const C = shell.theme;
  const s = styles(C);
  const activeGroup = group ?? (typeof params.group === "string" ? params.group : null);
  const highlightTier = typeof params.tier === "string" ? params.tier : typeof params.plan === "string" ? params.plan : null;

  const [billing, setBilling] = useState<"month" | "year">("month");
  const [products, setProducts] = useState<Record<string, ProductSubscription>>({});
  const [current, setCurrent] = useState<CurrentPlan>(NO_PLAN);
  const [statusError, setStatusError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { api.ensureStarted(); }, [api]);

  // Read through a ref: an inline loadCurrent must not re-run the load effect every render.
  const loadRef = useRef(loadCurrent);
  loadRef.current = loadCurrent;
  const refreshCurrent = useCallback(async (): Promise<CurrentPlan | null> => {
    const loader = loadRef.current ?? (cfg?.statusPath ? api.fetchPlanStatus : null);
    if (!loader) return NO_PLAN;
    const c = await loader().catch(() => null);
    setStatusError(!c);
    if (c) setCurrent(c);
    return c;
  }, [cfg, api]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      setLoadError(null);
      const c = await refreshCurrent();
      // Never load (or offer) the store for an account that must not buy here.
      if (c && !c.blocked) {
        try {
          setProducts(await api.loadPlans(activeGroup));
        } catch (e) {
          setProducts({});
          setLoadError(e instanceof PlansLoadError || e instanceof Error ? e.message : "Plans couldn't be loaded from the App Store.");
        }
      }
      setLoading(false);
    })();
  }, [refreshCurrent, api, activeGroup, attempt]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(shell.bridge.iapEvent, (e: IapEvent) => {
      setBusy(null);
      if (e.status === "ok") {
        void refreshCurrent();
        Alert.alert("You're all set", `Your ${shell.productName} subscription is active.`);
      } else if (e.status === "error") {
        Alert.alert("Purchase not completed", e.message);
      }
    });
    return () => sub.remove();
  }, [refreshCurrent, shell]);

  const sellable = useMemo<ShellPlan[]>(() => sellablePlans(cfg?.plans ?? [], products, activeGroup), [cfg, products, activeGroup]);
  const annual = hasAnnual(sellable);
  const plans = useMemo(() => visiblePlans(sellable, billing), [sellable, billing]);

  async function onBuy(p: ShellPlan) {
    setBusy(p.sku);
    try {
      await api.buy(p.sku);
    } catch (e) {
      setBusy(null);
      const msg = e instanceof Error ? e.message : String(e);
      if (!/cancel/i.test(msg)) Alert.alert("Purchase not completed", msg);
    }
  }

  async function onRestore() {
    setBusy("restore");
    try {
      const n = await api.restore();
      await refreshCurrent();
      if (n === 0) Alert.alert("Nothing to restore", "No active App Store subscription was found for this Apple ID.");
    } catch (e) {
      Alert.alert("Restore failed", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const available = !!cfg && iapAvailable();
  const label = current.label ?? cfg?.planLabels[current.plan] ?? current.plan;

  return (
    <SafeAreaView style={s.safe} edges={["top", "bottom"]}>
      <View style={s.header}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/" as never))} hitSlop={12}>
          <Text style={s.back}>‹ Back</Text>
        </Pressable>
        <Text style={s.headerTitle} numberOfLines={1}>{title ?? cfg?.title ?? `${shell.productName} Plans`}</Text>
        <View style={{ width: 52 }} />
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {!statusError && (
          <Text style={s.current}>
            Current plan: <Text style={s.currentStrong}>{label}</Text>
          </Text>
        )}

        {!available ? (
          <Text style={s.note}>Subscriptions aren&apos;t available on this device.</Text>
        ) : loading ? (
          <ActivityIndicator color={C.accent} style={{ marginTop: 32 }} />
        ) : statusError ? (
          <View style={s.errorBox}>
            <Text style={s.note}>Couldn&apos;t reach {shell.productName} to check your account. Check your connection and try again.</Text>
            <Pressable style={s.retryBtn} onPress={() => setAttempt((n) => n + 1)} hitSlop={8}>
              <Text style={s.retryTxt}>Try again</Text>
            </Pressable>
          </View>
        ) : current.blocked ? (
          // Billed elsewhere: one sentence, no price, no link (never double-bill).
          <View style={s.card}>
            <Text style={s.blurb}>{current.blocked}</Text>
          </View>
        ) : (
          <>
            {annual && (
              <View style={s.toggle}>
                {(["month", "year"] as const).map((iv) => (
                  <Pressable key={iv} onPress={() => setBilling(iv)} style={[s.toggleBtn, billing === iv && s.toggleOn]}>
                    <Text style={[s.toggleTxt, billing === iv && s.toggleTxtOn]}>{iv === "month" ? "Monthly" : "Annual"}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {plans.map((p) => {
              const prod = products[p.sku];
              const btn = planButton(current, p, !!prod, cfg?.planRank ?? {});
              const off = !btn.enabled || !!busy;
              return (
                <View key={p.sku} style={[s.card, highlightTier === p.tier && s.cardHi]}>
                  <View style={s.cardTop}>
                    <Text style={s.planName}>{p.name}</Text>
                    <Text style={s.price}>
                      {prod ? prod.displayPrice : "—"}
                      <Text style={s.per}>{p.interval === "month" ? " / month" : " / year"}</Text>
                    </Text>
                  </View>
                  <Text style={s.blurb}>{p.blurb}</Text>
                  <Pressable style={[s.buyBtn, off && s.buyOff]} disabled={off} onPress={() => void onBuy(p)}>
                    {busy === p.sku ? <ActivityIndicator color={C.onAccent} size="small" /> : <Text style={s.buyTxt}>{btn.label}</Text>}
                  </Pressable>
                </View>
              );
            })}

            {current.external && (
              <Text style={s.note}>{current.org ? "Your plan is managed by your organization." : "Your current plan can't be changed in the app."}</Text>
            )}
            {plans.length === 0 && (
              <View style={s.errorBox}>
                <Text style={s.note}>{loadError ?? "Plans couldn't be loaded from the App Store. Check your connection and try again."}</Text>
                <Pressable style={s.retryBtn} onPress={() => setAttempt((n) => n + 1)} disabled={loading} hitSlop={8}>
                  <Text style={s.retryTxt}>Try again</Text>
                </Pressable>
              </View>
            )}
          </>
        )}

        {available && (
          <View style={s.links}>
            <Pressable onPress={() => void onRestore()} disabled={!!busy} hitSlop={8}>
              <Text style={s.link}>{busy === "restore" ? "Restoring…" : "Restore Purchases"}</Text>
            </Pressable>
            {current.apple && (
              <Pressable onPress={() => void api.manageSubscriptions()} hitSlop={8}>
                <Text style={s.link}>Manage Subscription</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* App Review 3.1.2: auto-renewal terms + Terms of Use (EULA) and Privacy Policy links. */}
        <Text style={s.legal}>{RENEWAL_TERMS}</Text>
        <View style={s.links}>
          <Pressable onPress={() => void Linking.openURL(shell.termsUrl)} hitSlop={8}>
            <Text style={s.link}>Terms of Use</Text>
          </Pressable>
          <Pressable onPress={() => void Linking.openURL(shell.privacyUrl)} hitSlop={8}>
            <Text style={s.link}>Privacy Policy</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default SubscribeScreen;

const styles = (C: ShellTheme) =>
  StyleSheet.create({
    errorBox: { alignItems: "center", gap: 12, marginTop: 8 },
    retryBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10, borderWidth: 1, borderColor: C.accent },
    retryTxt: { color: C.accent, fontWeight: "700", fontSize: 14 },
    safe: { flex: 1, backgroundColor: C.bg },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12 },
    back: { color: C.accent, fontSize: 16, width: 52 },
    headerTitle: { color: C.text, fontSize: 17, fontWeight: "700", flex: 1, textAlign: "center" },
    body: { padding: 16, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" },
    current: { color: C.textMuted, fontSize: 14 },
    currentStrong: { color: C.text, fontWeight: "700" },
    toggle: { flexDirection: "row", backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 4, gap: 4 },
    toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
    toggleOn: { backgroundColor: C.border },
    toggleTxt: { color: C.textMuted, fontWeight: "600" },
    toggleTxtOn: { color: C.text },
    card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 16, gap: 10 },
    cardHi: { borderColor: C.accent },
    cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 },
    planName: { color: C.text, fontSize: 18, fontWeight: "700" },
    price: { color: C.text, fontSize: 18, fontWeight: "700" },
    per: { color: C.textMuted, fontSize: 13, fontWeight: "500" },
    blurb: { color: C.textMuted, fontSize: 14, lineHeight: 20 },
    buyBtn: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
    buyOff: { opacity: 0.45 },
    buyTxt: { color: C.onAccent, fontWeight: "700", fontSize: 15 },
    note: { color: C.textMuted, fontSize: 13, textAlign: "center" },
    links: { flexDirection: "row", justifyContent: "center", gap: 24, flexWrap: "wrap", marginTop: 4 },
    link: { color: C.accent, fontSize: 14, fontWeight: "600" },
    legal: { color: C.textMuted, fontSize: 11, lineHeight: 16, marginTop: 8 },
  });
