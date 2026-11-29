import { definePlatform, createClientPlatform } from "@allshift/platform";
export const platform = definePlatform({
  product: { name: "TestShift", slug: "testshift" },
  shell: { uaToken: "TestShiftApp", cookie: "ts_shell", bridgePrefix: "ts" },
  hosts: { canonical: "testshift.com" },
  supportEmail: "support@allshiftai.com",
});
export const client = createClientPlatform(platform);
export const shell = client.shell;
export const bridges = client.bridges;
