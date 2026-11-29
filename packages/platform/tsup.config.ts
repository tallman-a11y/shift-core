import { defineConfig } from "tsup";

// One entry per subpath so a client bundle only pulls what it imports, and the
// server-only modules (iap: node:crypto X509; next: next/headers) never reach a
// client component. Only the React hooks entry carries "use client".
const shared = {
  format: ["esm", "cjs"] as ("esm" | "cjs")[],
  dts: true,
  splitting: false,
  sourcemap: false,
  treeshake: true,
  external: ["react", "next", "next/headers", "node:crypto"],
};

export default defineConfig([
  {
    ...shared,
    clean: true,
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
  },
  {
    ...shared,
    clean: false,
    entry: { react: "src/react.ts" },
    banner: { js: '"use client";' },
  },
]);
