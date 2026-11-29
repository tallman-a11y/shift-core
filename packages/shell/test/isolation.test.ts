// Each subpath pulls in only its own peers. GroundShift (fully native, no WebView, no IAP)
// imports account / forgot-password / push / push-routing / telemetry / updates / review
// and must never drag react-native-webview, expo-iap or expo-speech-recognition into its
// bundle. The root entry must stay pure (no react-native at all) for node + conformance.
// Walks the BUILT graph the app will actually bundle: package.json exports → dist.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, test } from "vitest";
import { execSync } from "node:child_process";

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as { exports: Record<string, string | { default: string }> };

function entry(sub: string): string {
  const e = pkg.exports[sub];
  return join(pkgDir, typeof e === "string" ? e : e.default);
}

/** Every bare module id reachable from `file` through relative imports and literal requires. */
function reachable(file: string, seen = new Set<string>(), bare = new Set<string>()): Set<string> {
  if (seen.has(file)) return bare;
  seen.add(file);
  const src = readFileSync(file, "utf8");
  const ids = [
    ...src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+"([^"]+)"/g),
    ...src.matchAll(/(?:^|\n)\s*import\s+"([^"]+)"/g),
    ...src.matchAll(/require\("([^"]+)"\)/g),
  ].map((m) => m[1]);
  for (const id of ids) {
    if (id.startsWith(".")) {
      const next = resolve(dirname(file), id);
      if (existsSync(next)) reachable(next, seen, bare);
    } else bare.add(id.startsWith("@") ? id.split("/").slice(0, 2).join("/") : id.split("/")[0]);
  }
  return bare;
}

const HEAVY = ["react-native-webview", "expo-iap", "expo-speech-recognition"];

beforeAll(() => {
  if (!existsSync(join(pkgDir, "dist", "index.js"))) execSync("npm run build", { cwd: pkgDir, stdio: "ignore" });
}, 120_000);

describe("subpath isolation (GroundShift-safe pieces)", () => {
  for (const sub of ["./account", "./forgot-password", "./push", "./push-routing", "./telemetry", "./updates", "./review", "./duo", "./markdown"]) {
    test(`${sub} reaches none of ${HEAVY.join(", ")}`, () => {
      const deps = reachable(entry(sub));
      for (const h of HEAVY) expect([...deps], `${sub} → ${h}`).not.toContain(h);
    });
  }

  test("the root entry is pure: no react-native, no expo", () => {
    const deps = [...reachable(entry("."))];
    expect(deps.filter((d) => d === "react-native" || d.startsWith("expo") || d.startsWith("react-native-"))).toEqual([]);
  });

  test("./push-routing and ./review are pure too", () => {
    expect([...reachable(entry("./push-routing"))]).toEqual([]);
    expect([...reachable(entry("./review"))]).toEqual([]);
  });

  test("the canvas brings exactly its declared peers", () => {
    const deps = [...reachable(entry("./canvas"))].sort();
    expect(deps).toEqual(["expo", "expo-constants", "expo-iap", "expo-router", "expo-speech-recognition", "expo-web-browser", "react", "react-native", "react-native-safe-area-context", "react-native-webview"]);
  });
});
