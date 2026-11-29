// Ported from AgentShift build2/mobile lib/canvasPaths.test.ts. The signed-out landings
// are now config (webSession.signedOutPaths); the assertions are unchanged.
import { expect, test } from "vitest";
import { REUSE_MS, canReuseWebSession, classifyNavigation } from "../src/index.js";
import { agentshift } from "./products.js";

const as = agentshift();
const isSignedOutPath = (p: string) => classifyNavigation(as, `https://agentshiftapp.com${p}`) === "remint";

test("the shell re-mints on every signed-out landing: home, agent login, portal login", () => {
  for (const p of ["/", "/login", "/login/", "/portal/login", "/portal/login/"]) expect(isSignedOutPath(p), p).toBe(true);
  // "" is the bare origin, which URL normalises to "/".
  expect(classifyNavigation(as, "https://agentshiftapp.com")).toBe("remint");
});

test("app pages, the portal itself and look-alikes are not signed-out landings", () => {
  for (const p of ["/dashboard", "/settings", "/portal", "/loginx", "/upgrade", "/auth/token", "/onboarding"]) expect(isSignedOutPath(p), p).toBe(false);
});

test("a pushed canvas reuses the web session only for the same user, inside 50 minutes", () => {
  const now = 1_764_300_000_000;
  const last = { userId: "u1", at: now - 10 * 60_000 };
  expect(canReuseWebSession(last, "u1", now)).toBe(true);
  expect(canReuseWebSession(last, "u2", now)).toBe(false); // account switch on this device
  expect(canReuseWebSession(null, "u1", now)).toBe(false); // first canvas this launch
  expect(canReuseWebSession(last, null, now)).toBe(false);
  expect(canReuseWebSession({ userId: "u1", at: now - REUSE_MS }, "u1", now)).toBe(false);
  expect(canReuseWebSession({ userId: "u1", at: now + 1000 }, "u1", now)).toBe(false); // clock went backwards
});
