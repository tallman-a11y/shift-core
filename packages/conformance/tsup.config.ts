import { defineConfig } from "tsup";

export default defineConfig({
  entry: { index: "src/index.ts", check: "src/check.ts", cli: "src/cli.ts" },
  format: ["esm", "cjs"],
  dts: { entry: { index: "src/index.ts", check: "src/check.ts" } },
  splitting: false,
  sourcemap: false,
  clean: true,
  external: ["typescript", "vitest", "@allshift/platform", "@allshift/platform/config"],
});
