# Publish @allshift/ui 0.7.2 (Hide / pill in the engine + iPad canvas fit + launcher portal)

> **Update 2026-12-23: @allshift/ui 0.7.4 (patch), closing a window re-expands the ones left.** 0.7.3 re-tiled on close only while no window was user-placed, so after any move, resize or snap a closed window left its hole. `removeBlock` now calls `reflowAfterClose`: nothing locked → the default layout by count in reading order, `placed` cleared; something locked → locked windows stay put and the others tile into the largest free rectangle beside them (carve + region tiling, a gutter clear); phone → the Duo layout. No API change. Tests: `src/canvas/close.test.tsx` (+17). dist rebuilt.
> - Publish, ui only (core 0.6.1 is already live): `& "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1" ui`. It reads `C:\Users\tyler\shift-core\packages\ui`, so pull master there first (`git -C C:\Users\tyler\shift-core pull --ff-only`).
> - Every consumer then needs only a lockfile refresh to 0.7.4 (`^0.7.x` already allows it).

> **Update 2026-12-16 (night): 0.7.2 was never published (registry latest is still 0.7.1). The package is now 0.7.3 and ships everything below PLUS the iPhone Duo window tiers.**
> - `detectTier(innerWidth, innerHeight, coarse)` → `"compact"` (touch short side < 450: every 375–440 pt iPhone, the Duo FOLDED) holds ONE window; `"duo-portrait"` (450–599, upright: the Duo UNFOLDED at 466) stacks TWO; `"duo-landscape"` (same screen sideways) puts TWO SIDE BY SIDE; `"wide"` unchanged. `useCanvas().tier` exposes it; `mode` stays `"wide" | "phone"` so every existing consumer keeps working. `CanvasLimits` gains `compact`. Tests: `src/canvas/duo.test.ts` (+9).
> - Publish is the same command, with `ui` only (core 0.6.1 is live? check with `npm view @allshift/core version` — the script skips a live version anyway): `& "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1"`.
> - After it is live: RealShift PR "Duo window tiers" (branch `shift/duo-window-tiers`) carries the per-product follow-up; its description has the lockfile bump steps.

> **Update 2026-11-28 (evening): 0.7.2 now ALSO carries the canvas fit fix and the CanvasLauncher portal.**
> - `fitToBoard` fits HEIGHT as well as width. A layout restored from a desktop on an iPad (portrait) used to keep its short desktop windows and leave ~40% of the board empty (AgentShift play-through M6). The default layout now re-tiles to whatever board it lands on, and a user arrangement is scaled onto the new board.
> - `CanvasLauncher` portals its fixed overlay to `document.body`, so a `backdrop-filter` ancestor can no longer clip it (the "Everything" launcher was 59px tall in WebKit).
> - `CanvasTransition` portals its "Shift is assembling…" pill and top sweep to `document.body` and offsets them below the iOS safe area (a filter-animated ancestor was their containing block).
> - Tests: `src/canvas/fit.test.ts`, `src/canvas/CanvasTransition.test.tsx`, `src/canvas/CanvasLauncher.test.tsx` (jsdom dev dependency). dist rebuilt from this source.
> - Every product picks this up with the lockfile bump in section 3. No API change: products only need the version bump. AgentShift additionally stops persisting and restoring the demo account's layout (RealShift's "throwaway" rule).

Branch `ui-0.7.2-hide-pill` (worktree `C:\Users\tyler\shift-core-wt-pill`). Nothing is pushed or published yet.
Registry today: `@allshift/ui` latest = **0.7.1**, `@allshift/core` latest = **0.6.0** (unchanged by this release).

What ships: `<ShiftConcierge>` gets a built-in **Hide** (header button + Escape inside the panel) that folds it into a pill bottom-right; unread dot; per-device memory (`ash-concierge-closed:<product>`, `"1"`/`"0"`); reopen on a new `moment`; mount-gated pill (no SSR mismatch); focus + aria; reduced motion. New props: `hideable` (default **true**), `product`, `storageKey`, `defaultHidden`, `moment`, `reopenOnMoment`, `pillLabel`, `pillAttention`, `onOpen`, `onHiddenChange`. Details: `docs/WILL_FIRST_UI.md` (0.7.2 note).

## 1. Land the branch on master

> **Update 2026-11-28:** master already carries the 0.7.2 commits (fast-forwarded and pushed) plus **@allshift/core 0.6.1** (the onboarding concierge now introduces itself as Shift, never Will). Run the script with no argument so both packages publish.

`publish-ui.ps1` publishes from `C:\Users\tyler\shift-core\packages\<pkg>`, which is the **master checkout**, not this worktree. So master has to carry the commits first:

```powershell
cd C:\Users\tyler\shift-core
git status -sb                         # expect: ## master...origin/master, plus the unrelated " M package-lock.json"
git merge --ff-only ui-0.7.2-hide-pill
git push origin master
```

The uncommitted `package-lock.json` in that checkout is not part of this branch. The fast-forward doesn't touch it, so it goes through and leaves that change as it is.

`dist/` is committed and already built from this source. The package has no `prepublishOnly`, so what's in git is what ships. Optional re-check before publishing:

```powershell
npm run type-check -w packages/ui; npm test -w packages/ui; npm pack --dry-run -w packages/ui   # version: 0.7.2, 9 files
```

## 2. Publish (Tyler's npm automation token)

```powershell
& "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1"          # publishes @allshift/core 0.6.1 AND @allshift/ui 0.7.2
```

It reads `shift-core\packages\ui\package.json` (0.7.2), skips it if that version is already live, and asks once for the `npm_...` automation token (written to a temp `.npmrc` and deleted afterwards). It then runs `npm publish --access public` and polls until the registry shows 0.7.2. Passing `ui` skips core, which is already live at 0.6.0. If the poll times out, check by hand:

```powershell
npm view @allshift/ui version          # 0.7.2
```

## 3. Per-product follow-up (after 0.7.2 is live)

Caret ranges on 0.x: `^0.7.1` already allows 0.7.2, but each lockfile pins 0.7.1, so each repo needs the lockfile refresh. AbleShift's `^0.6.0` does not reach 0.7 at all. Past bumps (`23127c7` RealShift, `b5569ab` AgentShift) changed `package.json` and the root `package-lock.json` only. Do the same here.

Only RealShift mounts `<ShiftConcierge>` today among the four. I searched every local and remote branch of AgentShift, FundShift and AbleShift. With `hideable` defaulting to true, any product that mounts it gets Hide plus the pill with no code.

### RealShift — `C:\Users\tyler\rs-cg-wt` (branch `homepage-restructure`), app `apps/web`

**Ship the bump and the code deletion in ONE commit.** If you bump alone, the panel shows two Hide buttons: the engine's and the one the wrapper portals into the header. If a bump must go out first, pass `hideable={false}` until the deletion lands.

1. **Bump + lockfile.** `rs-cg-wt`'s `node_modules` (root and `apps/web`) are junctions into `C:\Users\tyler\RealShift`, so do NOT run a normal install here; refresh the lockfile only:
   ```powershell
   cd C:\Users\tyler\rs-cg-wt
   npm install @allshift/ui@0.7.2 -w apps/web --package-lock-only
   ```
   That writes `apps/web/package.json` → `"@allshift/ui": "^0.7.2"` and updates the root `package-lock.json` (the workspace lockfile; `apps/web/package-lock.json` has no `@allshift/ui` entry). Vercel installs from the lockfile, so previews get 0.7.2. Local `next dev` in this worktree keeps using RealShift's shared `node_modules` (0.7.1) until that checkout installs.

2. **Code.** The patch below deletes the wrapper's hide/pill machinery (closed-key read, unread counter, moment-reopen ref, `closePanel`/`openPanel`, the `MutationObserver` header portal, the portaled pill, the mount gate, and the `ShiftBar` / `createPortal` / `useLayoutEffect` imports). It deletes the now-dead `.rs-cg-open`, `.rs-cg-open-dot` and `.rs-cg-close` CSS. In their place it passes the new props.

   It keeps:
   - `MUTE_KEY`;
   - `CLOSED_KEY` (passed as `storageKey`, so every device keeps its remembered choice);
   - `QUIET_OPENER` and the dwell nudge (`offer` timer).

   Verified 2026-11-28: `git apply --check` is clean against `rs-cg-wt` HEAD `5fb5718`, and the patched file type-checks against the 0.7.2 types with `noUnusedLocals`. To apply, save the block below as `ui-0.7.2.patch` at the `rs-cg-wt` root and run `git apply ui-0.7.2.patch`.

```diff
diff --git a/apps/web/app/globals.css b/apps/web/app/globals.css
index 44f7838..5bdb7e8 100644
--- a/apps/web/app/globals.css
+++ b/apps/web/app/globals.css
@@ -417,32 +417,3 @@ html[data-shell] .commerce { display: none !important; }
   --shift-surface-2: rgba(1, 3, 8, 0.96);
   --shift-border: var(--card-border);
 }
-
-/* Concierge open/close (2026-11-20): "Hide" folds the Shift panel into this button; the
-   engine keeps running and a new line while hidden shows the dot. */
-.rs-cg-open {
-  position: fixed;
-  right: 16px;
-  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
-  z-index: 60;
-  display: inline-flex;
-  align-items: center;
-  gap: 10px;
-  padding: 10px 16px 10px 14px;
-  border-radius: 999px;
-  color: var(--shift-fg, rgba(255, 255, 255, 0.92));
-  font: inherit;
-  font-size: 14px;
-  font-weight: 600;
-  letter-spacing: 0.01em;
-  cursor: pointer;
-}
-.rs-cg-open:focus-visible { outline: 2px solid var(--shift-accent, #5b8cff); outline-offset: 2px; }
-.rs-cg-open-dot {
-  width: 8px;
-  height: 8px;
-  border-radius: 999px;
-  background: var(--shift-accent, #5b8cff);
-  box-shadow: 0 0 0 3px color-mix(in srgb, var(--shift-accent, #5b8cff) 25%, transparent);
-}
-.rs-cg-close { margin-left: 8px; }
diff --git a/apps/web/components/concierge/RealShiftConcierge.tsx b/apps/web/components/concierge/RealShiftConcierge.tsx
index d6551e0..3f07d83 100644
--- a/apps/web/components/concierge/RealShiftConcierge.tsx
+++ b/apps/web/components/concierge/RealShiftConcierge.tsx
@@ -1,9 +1,7 @@
 "use client";
 
-import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
-import { createPortal } from "react-dom";
+import { useCallback, useEffect, useMemo, useRef, useState } from "react";
 import {
-  ShiftBar,
   ShiftConcierge,
   useConcierge,
   useConciergeFields,
@@ -226,21 +224,12 @@ export default function RealShiftConcierge({ moment, initialName = null, nameFie
 
   // Open / close. Angela (2026-11-20, via Tyler): "put the Shift chat box as a button you can open
   // and close so it doesn't just stay open on the screen" — it was covering the pricing cards.
-  // "Hide" folds the panel into a small Shift button; the engine (voice, lines, moment) keeps
-  // running underneath, and a line that arrives while hidden puts a dot on the button. The
-  // choice is remembered per device; a NEW moment (landing → wizard) reopens, since Shift is
-  // then guiding a flow the person started.
+  // Built into @allshift/ui 0.7.2's <ShiftConcierge>: Hide (and Escape) folds the panel into a
+  // pill, the engine keeps running, a line while hidden lights the dot, the choice is remembered
+  // per device (CLOSED_KEY, so existing devices keep theirs), a NEW moment reopens, and the pill
+  // renders only after mount (the #418 fix). RealShift keeps only its quiet-page opener and the
+  // pricing dwell nudge.
   const [closed, setClosed] = useState(quiet);
-  const [unread, setUnread] = useState(false);
-  // The folded pill is portaled into document.body. The server renders nothing for
-  // it, so the client's FIRST pass must render nothing too or React throws hydration
-  // error #418 on every quiet marketing page (/pricing etc., audit 2026-11-26).
-  const [mounted, setMounted] = useState(false);
-  useEffect(() => { setMounted(true); }, []);
-  useLayoutEffect(() => {
-    if (quiet) return;
-    try { if (window.localStorage.getItem(CLOSED_KEY) === "1") setClosed(true); } catch { /* private mode */ }
-  }, [quiet]);
   // Dwell nudge (pricing): after a while on the page the button changes its label and
   // shows a dot. Nothing is spoken until the visitor opens it.
   const [offer, setOffer] = useState(false);
@@ -249,40 +238,9 @@ export default function RealShiftConcierge({ moment, initialName = null, nameFie
     const t = setTimeout(() => setOffer(true), nudge.afterMs);
     return () => clearTimeout(t);
   }, [quiet, nudge, closed, offer]);
-  const lineCount = c.state.lines.length;
-  const seenLines = useRef(lineCount);
-  useEffect(() => {
-    if (closed) { if (lineCount > seenLines.current) setUnread(true); }
-    else { seenLines.current = lineCount; setUnread(false); }
-  }, [closed, lineCount]);
-  const lastMoment = useRef(moment);
-  useEffect(() => {
-    if (moment !== lastMoment.current) { lastMoment.current = moment; setClosed(false); }
-  }, [moment]);
-  const closePanel = useCallback(() => {
-    setClosed(true);
-    try { window.localStorage.setItem(CLOSED_KEY, "1"); } catch { /* private mode */ }
-  }, []);
-  const openPanel = useCallback(() => {
-    setClosed(false);
-    if (quiet) {
-      if (cRef.current.state.lines.length === 0) cRef.current.say(offer && nudge ? nudge.text : QUIET_OPENER);
-      return;
-    }
-    try { window.localStorage.setItem(CLOSED_KEY, "0"); } catch { /* private mode */ }
+  const onOpen = useCallback(() => {
+    if (quiet && cRef.current.state.lines.length === 0) cRef.current.say(offer && nudge ? nudge.text : QUIET_OPENER);
   }, [quiet, nudge, offer]);
-  // The "Hide" button lives in the panel's own header row. The panel is a shared @allshift/ui
-  // component (and remounts when it switches dock ↔ float), so the button is portaled into the
-  // header whenever one exists rather than added to the package.
-  const [head, setHead] = useState<HTMLElement | null>(null);
-  useEffect(() => {
-    if (closed) { setHead(null); return; }
-    const find = () => document.querySelector<HTMLElement>(".ash-cg .ash-cg-head");
-    setHead(find());
-    const mo = new MutationObserver(() => { const h = find(); setHead((prev) => (prev === h ? prev : h)); });
-    mo.observe(document.body, { childList: true, subtree: true });
-    return () => mo.disconnect();
-  }, [closed]);
 
   const toggleMute = useCallback(() => {
     try { window.localStorage.setItem(MUTE_KEY, c.state.muted ? "0" : "1"); } catch { /* private mode */ }
@@ -291,24 +249,7 @@ export default function RealShiftConcierge({ moment, initialName = null, nameFie
 
   if (!CONCIERGE_ENABLED) return null;
 
-  if (closed) {
-    const pill = (
-      <button
-        type="button"
-        className="ash-surface rs-cg-open"
-        onClick={openPanel}
-        aria-label={unread || offer ? "Open Shift — new message" : "Open Shift"}
-      >
-        <ShiftBar state={c.barState} size={5} />
-        <span>{offer && nudge ? nudge.label : "Shift"}</span>
-        {(unread || offer) && <span className="rs-cg-open-dot" aria-hidden />}
-      </button>
-    );
-    return mounted ? createPortal(pill, document.body) : null;
-  }
-
   return (
-    <>
     <ShiftConcierge
       lines={c.state.lines}
       barState={c.barState}
@@ -326,11 +267,14 @@ export default function RealShiftConcierge({ moment, initialName = null, nameFie
       speakerName="Shift"
       permissionText="Answer out loud, or type below. Your call, and you can switch any time."
       className={className}
+      product="realshift"
+      storageKey={quiet ? null : CLOSED_KEY}
+      defaultHidden={quiet}
+      moment={moment}
+      pillLabel={offer && nudge ? nudge.label : undefined}
+      pillAttention={offer}
+      onOpen={onOpen}
+      onHiddenChange={setClosed}
     />
-    {head && createPortal(
-      <button type="button" className="ash-cg-mute rs-cg-close" onClick={closePanel} aria-label="Hide Shift">Hide</button>,
-      head,
-    )}
-    </>
   );
 }
```

3. **What changes for a RealShift visitor.** All of it is deliberate:
   - **The pill takes RealShift's colours.** It carries `.ash-cg`, so the scoped tokens in `globals.css` (`--shift-accent: var(--teal)`, navy `--shift-surface`) now reach it. The old `.rs-cg-open` pill sat outside `.ash-cg` and got the neutral fallbacks: a blue `#5b8cff` dot and a grey surface. Its height is now at least 44px; the old pill was about 40px.
   - **Quiet pages (`/pricing` …) no longer write `rs-concierge-closed`.** They use `storageKey={null}`. Before, a Hide on a quiet page folded Shift on the homepage too. Opening on a quiet page never wrote anything, before or now.
   - **The unread dot lights only for Shift's lines.** A user line no longer lights it. It still works past the 40-line transcript cap; the old count-based check stopped growing there.
   - **New keyboard and focus behaviour.** Escape inside the panel hides it. Focus moves to the pill on Hide. On open it goes to the Shift box on wide screens, or to Hide on phones.
   - **Pill labels:** "Open Shift" / "Open Shift, new message". With the nudge: "<label>, open Shift".
4. **Before push** (RealShift practice): `npx tsc --noEmit`, `npx eslint .`, `node scripts/check-schema.mjs`. Then walk it:
   - Homepage: Hide → pill → reload → still folded. Open → reload → open.
   - `/pricing`: console free of React #418, the pill shows the nudge label + dot after `afterMs`, and opening says the nudge line.
   - Signup → wizard: the moment change reopens a hidden panel.

   No OTA while an App Store build is under review (standing RealShift rule).

### AgentShift — `C:\Users\tyler\agentshift`

Checked out on `duo`, which is 8 commits ahead of `main` (main has nothing duo lacks). Do the bump on the branch that ships next.

```powershell
cd C:\Users\tyler\agentshift
npm install @allshift/ui@0.7.2      # package.json "^0.7.1" -> "^0.7.2" + package-lock.json (real node_modules here)
```

No code: AgentShift doesn't mount `<ShiftConcierge>` yet. When it does (Phase 2), pass `product="agentshift"` and `moment={...}`, and it gets the pill for free.

### FundShift — `C:\Users\tyler\lendshift`

Checked out on `duo`, 11 ahead of `master`.

```powershell
cd C:\Users\tyler\lendshift
npm install @allshift/ui@0.7.2      # "^0.7.1" -> "^0.7.2" + package-lock.json
```

No code (no `<ShiftConcierge>` mount yet). Later: `product="fundshift"`.

### AbleShift — `C:\Users\tyler\ableshift`

Checked out on `duo`, 3 ahead of `main`. Currently `"@allshift/ui": "^0.6.0"` and `"@allshift/core": "^0.5.1"`.

```powershell
cd C:\Users\tyler\ableshift
npm install @allshift/ui@0.7.2      # "^0.6.0" -> "^0.7.2" + package-lock.json
```

0.6.0 → 0.7.2 is additive. I diffed `packages/ui` from `6b17305` (0.6.0) to this branch: nothing changed outside `src/concierge/`, `src/index.ts` (the new exports) and the new `.ash-cg-*` rules in `canvas.css`. The only package change is the `react-dom >=18` peer dependency, and AbleShift already has react-dom 19.2.8. ui doesn't depend on core, so core can stay at 0.5.1 until AbleShift mounts the concierge (Phase 3: then core ^0.6.0, `product="ableshift"`). Run `npx tsc --noEmit` and a quick look at `/app` after the bump.

### Also affected: GroundShift — `C:\Users\tyler\gso\frontend` (not on the list, but it mounts the concierge)

`main`, `"@allshift/ui": "^0.7.1"`. `components/concierge/GroundShiftConcierge.tsx` mounts `<ShiftConcierge>` on `/`, `/register`, `/setup` and `/driver/login`. Because `hideable` defaults to true, bumping turns Hide + the pill on there automatically. Consider:
- passing `product="groundshift"` (otherwise the key is `ash-concierge-closed:shift`);
- passing `moment={...}`;
- `hideable={false}` on any page where Will must stay up.

Deploy outside the nightly window (never during a run; nightly is 20:30 CT).
