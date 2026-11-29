import { defineConfig } from "tsup";

// The React hooks entry. tsup strips per-file "use client" directives when bundling,
// so re-assert it on the bundle (same reason as packages/ui) — otherwise a server
// component importing a hook module crashes.
export default defineConfig({
  entry: { react: "src/react.ts" },
  format: ["esm", "cjs"],
  dts: true,
  splitting: false,
  sourcemap: false,
  clean: false,
  external: ["react"],
  banner: { js: '"use client";' },
});
