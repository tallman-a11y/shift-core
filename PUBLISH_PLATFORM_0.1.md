# Publish @allshift/platform 0.1.0 + @allshift/conformance 0.1.0 (the shared web platform and the family checklist)

Branch `platform-0.1` (worktree `C:\Users\tyler\shift-core-wt-platform`). It is pushed to origin. Nothing is merged or published yet.
Registry today: `@allshift/core` latest = **0.6.1**, `@allshift/ui` latest = **0.7.2** (if the 0.7.2 publish went out). `@allshift/platform` and `@allshift/conformance` **do not exist on npm yet**. This is their first publish.

What ships:
- **`@allshift/platform` 0.1.0.** One `definePlatform({...})` config per product, plus 19 subpath modules:
  - `config`, `shell`, `shell-copy`, `bridges`, `speech`, `react`, `next`;
  - `iap`, `bot`, `errors`, `rate-limit`, `cron`, `moderation`;
  - `storage`, `hosts`, `auth`, `demo`, `checkout`, `privacy`.
  - Each module is the most advanced of the RealShift / AgentShift / FundShift copies, with its source named in its header.
  - 203 tests.
  - Full module map and the per-product migration guide: `docs/PLATFORM.md`.
- **`@allshift/conformance` 0.1.0.**
  - `runFamilyConformance({ root, platformConfig, mobileRoot })` turns 32 family rules into vitest tests.
  - 5 profiles: `brand`, `web`, `store-shell`, `ai-routes`, `native-app`.
  - Written-reason allowlists.
  - The `shift-conformance` CLI.
  - 83 self-tests against pass/fail fixture repos.
  - Dry-run drift map for all products: `docs/PLATFORM.md` §4.
- **No change to `@allshift/core` or `@allshift/ui`.** Their source and dist are untouched on this branch.

## 1. Land the branch on master

`publish-ui.ps1` publishes from `C:\Users\tyler\shift-core\packages\<pkg>`, which is the **master checkout**, not this worktree. So master has to carry the commits first:

```powershell
cd C:\Users\tyler\shift-core
git fetch origin
git status -sb                         # expect: ## master...origin/master (plus the unrelated " M package-lock.json" if it is still there)
git merge --ff-only origin/platform-0.1
git push origin master
npm install                            # links the two new workspaces into node_modules (the lockfile on the branch already lists them)
```

If master has moved since `1a75a03a` (the branch base), `--ff-only` refuses. In that case use `git merge origin/platform-0.1`, which is conflict-free (the branch only adds `packages/platform`, `packages/conformance`, `docs/PLATFORM.md`, this note, `.github/workflows/publish.yml` and lockfile entries), then push.

`dist/` is committed and already built from this source. Neither package has a `prepublishOnly`, so what's in git is what ships. Optional re-check before publishing:

```powershell
npm run type-check -w packages/platform; npm test -w packages/platform      # 203 tests
npm run type-check -w packages/conformance; npm test -w packages/conformance  # 83 tests
npm pack --dry-run -w packages/platform      # @allshift/platform@0.1.0, dist/* (80 files) + package.json
npm pack --dry-run -w packages/conformance   # @allshift/conformance@0.1.0, dist/* + package.json
```

**Order matters only for installs.** `@allshift/conformance` depends on `@allshift/platform ^0.1.0`, so publish platform first. The script change below does that.

## 2. Publish (Tyler's npm automation token)

**`publish-ui.ps1` needs a one-line change before it can publish the new packages.** Its default list is `@("core", "ui")`, so with no argument it never reaches `platform` or `conformance`. Proposed change (not applied; the script lives outside the repo):

```diff
--- C:\Users\tyler\.claude\shift-ops\publish-ui.ps1
-# Publish the shift-core packages (@allshift/core, then @allshift/ui) with an npm
+# Publish the shift-core packages (@allshift/core, @allshift/ui, @allshift/platform, then @allshift/conformance) with an npm
 # AUTOMATION token (bypasses 2FA). Run in PowerShell:
-#   & "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1"            # both packages
+#   & "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1"            # every package (already-live versions are skipped)
 #   & "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1" ui         # just one
-param([string[]]$Packages = @("core", "ui"))
+param([string[]]$Packages = @("core", "ui", "platform", "conformance"))
```

Nothing else changes:
- It already skips a version that is live.
- It loops in list order, so platform is published before conformance.
- `npm view` on a package that does not exist yet prints nothing. `$live` is then empty, not equal to `0.1.0`, so the package is published.
- `--access public` is required for a first publish of a scoped package, and the script already passes it.

Then:

```powershell
& "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1"                    # core/ui skip (live); publishes platform 0.1.0 then conformance 0.1.0
# or, without editing the script:
& "C:\Users\tyler\.claude\shift-ops\publish-ui.ps1" platform conformance
```

The second form works with the script exactly as it is today, because `$Packages` is a parameter. If the poll times out, check by hand:

```powershell
npm view @allshift/platform version      # 0.1.0
npm view @allshift/conformance version   # 0.1.0
```

## 3. Per-product follow-up (after 0.1.0 is live)

**No product changes yet** (PLATFORM_PLAN.md order). Migration is a separate, scheduled step per product, and the file-by-file guide is in `docs/PLATFORM.md` §5. Two items from the dry run are worth doing before the migration, because they are live risks:

- **FundShift: `lib/shift/auth.ts` returns the service-role client for Bearer callers** (6 routes; the same IDOR RealShift fixed in `a29c225`). Fix it in the FundShift fix wave, whether or not the platform has landed.
- **Every product: the Stripe subscription checkout and portal routes don't refuse the store shell** (RealShift `billing/checkout|portal`; AgentShift and FundShift `stripe/checkout|portal`). FundShift fix/iap already adds it. AgentShift and RealShift should add `shellCheckoutRefusal` before their next review.

When a product migrates:
1. `npm install @allshift/platform@^0.1.0` and `npm install -D @allshift/conformance@^0.1.0`.
2. Add `lib/platform.ts` and `conformance.test.ts` (`docs/PLATFORM.md` §1 and §3).
3. Swap the imports (§5), then raise `platform/local-copies` to `error`.

Order:
- **AgentShift** first, right after build2 is merged (coordinator).
- **FundShift** after its fix wave (FundShift session). Decide the Stripe-billed IAP policy first (§7 of the doc).
- **RealShift** last, as a pure refactor. Behaviour changes are listed in §5. No OTA while an App Store build is under review.
- **GroundShift** later: profiles `web` + `ai-routes`; the backend uses the framework-free modules. Deploy outside the nightly window (never during a run; nightly is 20:30 CT).

## 4. Recommended: npm Trusted Publishing from GitHub Actions (no more tokens)

With Trusted Publishing, npm accepts a publish only from a named workflow file in a named repo, authenticated by GitHub's OIDC token. No npm token exists anywhere, so there is nothing for Tyler to mint, paste or rotate. Every release also gets an npm provenance badge that links the tarball to the exact commit.

The workflow is already on this branch: `.github/workflows/publish.yml`. It is **disabled**: every job checks the repo variable `NPM_TRUSTED_PUBLISHING == "true"`, which is not set. Once enabled:
- **Trigger:** a tag `publish-*`, or a manual run.
- **Gates:** type-check, test and build for all workspaces.
- **Publish:** each package whose version is not live, with `--provenance`.

**One-time setup (about 10 minutes, once all four packages exist on npm):**

1. **Publish once with the token** (§2). Trusted Publishing is configured per package on npmjs.com, so `@allshift/platform` and `@allshift/conformance` must exist first. `core` and `ui` already exist.
2. **On npmjs.com, for each of** `@allshift/core`, `@allshift/ui`, `@allshift/platform` and `@allshift/conformance`:
   - Open the package → **Settings** → **Trusted Publisher** → **GitHub Actions**.
   - Organization or user: `tallman-a11y`.
   - Repository: `shift-core`.
   - Workflow filename: `publish.yml`.
   - Environment name: `npm-publish` (it must match the workflow's `environment:`).
3. **Optional but recommended, on the same Settings page:** set **Publishing access** to "Require two-factor authentication and disallow tokens". After that, even a leaked automation token cannot publish. The old token path (`publish-ui.ps1`) then stops working by design.
4. **On GitHub** (`tallman-a11y/shift-core` → Settings):
   - Environments → **New environment** `npm-publish`. Optionally add yourself as a required reviewer, so each publish waits for a click.
   - Secrets and variables → Actions → **Variables** → New repository variable `NPM_TRUSTED_PUBLISHING` = `true`.
5. **First release through the workflow:** bump a version, merge to master, then:
   ```powershell
   cd C:\Users\tyler\shift-core
   git tag publish-2026-12-01; git push origin publish-2026-12-01
   ```
   Watch Actions → "Publish packages". Versions that are already live are skipped.

Notes:
- The workflow installs `npm@11.6.2`, because Trusted Publishing needs npm ≥ 11.5.1. Node 24's bundled npm may already be new enough.
- `publish-ui.ps1` can stay as the fallback until step 3 is done. After that, retire it, or keep it for emergencies with a fresh automation token, which only works if you skip step 3.
- Dependabot's `github-actions` updates will propose newer `actions/checkout` / `actions/setup-node` majors for this workflow like the others. They are safe to take.
