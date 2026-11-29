# @allshift/shell

The Shift family's shared Expo / React Native app shell: the canvas WebView, Apple IAP,
the subscribe screen, the native speech bridge, account helpers, forgot-password, push
routing, telemetry, OTA-at-launch, the OTA preflight bin, the Duo decision and
MarkdownText. Product specifics go through `defineShell({...})`.

Native modules are peer dependencies (the app autolinks them). Adopting the shell needs
a NEW binary per app; never OTA it onto an older build.

Full module map, native setup and the per-app migration guide: `docs/SHELL.md` in the
shift-core repo.
