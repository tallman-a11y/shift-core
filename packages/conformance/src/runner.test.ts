// The one-file product integration, exactly as a product writes it — against the pass fixture.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { definePlatform } from "@allshift/platform/config";
import { runFamilyConformance } from "./index";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..", "fixtures", "pass");

runFamilyConformance({
  root,
  mobileRoot: join(root, "mobile"),
  messaging: true,
  privacy: { exportTables: { notes: "user_id" }, excluded: {} },
  platformConfig: definePlatform({
    product: { name: "TestShift", slug: "testshift" },
    shell: { uaToken: "TestShiftApp", cookie: "ts_shell", bridgePrefix: "ts" },
    hosts: { canonical: "testshift.com" },
    supportEmail: "support@allshiftai.com",
    plans: { order: ["trial", "pro"], baseline: "trial" },
    apple: { bundleId: "com.allshiftai.testshift", products: { "com.allshiftai.testshift.pro.monthly": { plan: "pro" } } },
  }),
});
