# @allshift/conformance

The Shift family checklist as a vitest kit. Add one test file to a product:

```ts
import { runFamilyConformance } from "@allshift/conformance";
import { platform } from "@/lib/platform";
runFamilyConformance({ root: process.cwd(), platformConfig: platform, mobileRoot: "../mobile", messaging: true });
```

Every family rule (store-shell commerce, Privacy/Terms reachability, account deletion, native sign-out, fixed-overlay portals, demo throwaway, bot shell-exemption, cron guard, Bearer never service-role, spend routes rate limited, the shell APP RULE in AI routes, RLS on every table, Info.plist purpose strings, IAP product ids, no "Will") becomes a test. Profiles (`brand`, `web`, `store-shell`, `ai-routes`, `native-app`) let a product opt into the rules that fit. Exceptions go in `allow: [{ rule, file, reason }]` — a written reason is required, and stale entries fail.

CLI: `shift-conformance --root <dir> --config <config.json> [--mobile <dir>] [--profiles web,ai-routes] [--json]`.

Rule list and the family drift map: `docs/PLATFORM.md` in shift-core.
