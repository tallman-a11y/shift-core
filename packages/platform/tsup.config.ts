import { defineConfig } from "tsup";

// One entry per subpath so a client bundle only pulls what it imports, and the
// server-only modules (iap: node:crypto X509; next: next/headers) never reach a
// client component. The React hooks entry is built separately (tsup.react.config.ts)
// because it alone carries the "use client" banner, and two configs in one run race
// on `clean`.
export default defineConfig({
  format: ["esm", "cjs"],
  dts: true,
  splitting: false,
  sourcemap: false,
  treeshake: true,
  clean: true,
  external: ["react", "next", "next/headers", "node:crypto"],
  entry: {
    index: "src/index.ts",
    config: "src/config.ts",
    shell: "src/shell.ts",
    "shell-copy": "src/shell-copy.ts",
    bridges: "src/bridges.ts",
    speech: "src/speech.ts",
    next: "src/next.ts",
    bot: "src/bot.ts",
    errors: "src/errors.ts",
    "rate-limit": "src/rate-limit.ts",
    cron: "src/cron.ts",
    iap: "src/iap.ts",
    moderation: "src/moderation.ts",
    storage: "src/storage.ts",
    hosts: "src/hosts.ts",
    auth: "src/auth.ts",
    demo: "src/demo.ts",
    checkout: "src/checkout.ts",
    privacy: "src/privacy.ts",
  },
});
