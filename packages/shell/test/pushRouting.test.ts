// Ported from AgentShift build2/mobile lib/pushRouting.test.ts: AgentShift's tab table
// through the shared createPushRouter must give exactly the old answers.
import { expect, test } from "vitest";
import { createPushRouter, isFreshTap, tappedAtMs } from "../src/index.js";

type TabHref = "/(tabs)" | "/(tabs)/deals" | "/(tabs)/people" | "/(tabs)/money";
const { tabForWebPath, routeForPush } = createPushRouter<TabHref>({
  homeScreen: "today",
  tabs: [
    { screen: "deals", href: "/(tabs)/deals", canvasPath: "/pipeline", webPaths: [/^\/(pipeline|transactions|showings|offers)(\/|\?|$)/] },
    { screen: "people", href: "/(tabs)/people", canvasPath: "/contacts", webPaths: [/^\/(contacts|open-houses|farms)(\/|\?|$)/] },
    { screen: "money", href: "/(tabs)/money", canvasPath: "/production", webPaths: [/^\/(production|forecast|commissions|expenses)(\/|\?|$)/] },
    { screen: "today", href: "/(tabs)", canvasPath: "/dashboard", webPaths: [/^\/(dashboard|leads|sphere|deadlines)(\/|\?|$)/] },
  ],
});

test("web routes map to the tab that owns them (the web MobileTabBar groups)", () => {
  expect(tabForWebPath("/pipeline")).toBe("/(tabs)/deals");
  expect(tabForWebPath("/transactions/123")).toBe("/(tabs)/deals");
  expect(tabForWebPath("/showings?day=1")).toBe("/(tabs)/deals");
  expect(tabForWebPath("/contacts")).toBe("/(tabs)/people");
  expect(tabForWebPath("/commissions")).toBe("/(tabs)/money");
  expect(tabForWebPath("/dashboard")).toBe("/(tabs)");
  expect(tabForWebPath("/cma")).toBeNull();
  expect(tabForWebPath("/pipelines")).toBeNull();
});

test("phones on tabs: screens and paths route natively; unknown paths open the canvas", () => {
  expect(routeForPush({ screen: "deals" }, false)).toEqual({ kind: "tab", href: "/(tabs)/deals" });
  expect(routeForPush({ screen: "today" }, false)).toEqual({ kind: "tab", href: "/(tabs)" });
  expect(routeForPush({ path: "/contacts/9" }, false)).toEqual({ kind: "tab", href: "/(tabs)/people" });
  expect(routeForPush({ path: "/shiftsign" }, false)).toEqual({ kind: "canvas", next: "/shiftsign" });
  expect(routeForPush({ screen: "canvas", path: "/cma" }, false)).toEqual({ kind: "canvas", next: "/cma" });
  expect(routeForPush({ path: "//evil.example" }, false)).toEqual({ kind: "tab", href: "/(tabs)" });
  expect(routeForPush(undefined, false)).toEqual({ kind: "tab", href: "/(tabs)" });
});

test("canvas devices get a web route for everything", () => {
  expect(routeForPush({ screen: "money" }, true)).toEqual({ kind: "canvas", next: "/production" });
  expect(routeForPush({ path: "/deadlines" }, true)).toEqual({ kind: "canvas", next: "/deadlines" });
  expect(routeForPush({ url: "/contacts" }, true)).toEqual({ kind: "canvas", next: "/contacts" });
  expect(routeForPush({}, true)).toEqual({ kind: "canvas", next: "/dashboard" });
});

test("push date: iOS seconds and Android milliseconds normalise to the same instant", () => {
  expect(tappedAtMs(1_764_300_000)).toBe(1_764_300_000_000);
  expect(tappedAtMs(1_764_300_000_000)).toBe(1_764_300_000_000);
  expect(Number.isNaN(tappedAtMs(undefined))).toBe(true);
  expect(Number.isNaN(tappedAtMs("1764300000"))).toBe(true);
  expect(Number.isNaN(tappedAtMs(Number.NaN))).toBe(true);
});

test("freshness: inside five minutes routes, older does not, unreadable fails open", () => {
  const now = 1_764_300_000_000;
  expect(isFreshTap(now / 1000 - 60, now)).toBe(true); // iOS, 1 min ago
  expect(isFreshTap(now - 4 * 60_000, now)).toBe(true); // Android, 4 min ago
  expect(isFreshTap(now / 1000 - 6 * 60, now)).toBe(false); // iOS, 6 min ago
  expect(isFreshTap(now - 3 * 86_400_000, now)).toBe(false); // days-old replay
  expect(isFreshTap(undefined, now)).toBe(true);
  expect(isFreshTap(null, now)).toBe(true);
});

test("a router needs a tab", () => {
  expect(() => createPushRouter({ tabs: [] })).toThrow();
});
