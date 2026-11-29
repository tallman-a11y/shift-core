# @allshift/platform

The Shift family's shared web platform: store-shell detection, the native bridges (sign-out, IAP, speech), Apple IAP verification and the never-lower grant rule, bot and error-report filtering, rate limits, the cron guard, moderation helpers, storage-owner and host checks. Product specifics come from one `definePlatform({...})` config.

```ts
import { definePlatform, createClientPlatform } from "@allshift/platform";
export const platform = definePlatform({ product: { name: "RealShift", slug: "realshift" }, shell: { uaToken: "RealShiftApp", cookie: "rs_shell", bridgePrefix: "rs" }, hosts: { canonical: "realshiftapp.com" }, supportEmail: "support@allshiftai.com" });
export const { shell, bridges, speech, bot, reportClientError } = createClientPlatform(platform);
```

Import subpaths (`@allshift/platform/shell`, `/rate-limit`, `/iap`, `/cron`, …) so each bundle carries only what it uses. `/iap` is server-only (`node:crypto`); `/next` needs Next; `/react` is the `"use client"` hooks. Everything else is framework-free and runs in a plain Node server too.

Module map, sources and the per-product migration guide: `docs/PLATFORM.md` in shift-core.
