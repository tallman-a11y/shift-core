import { shouldReload, withCap } from "./updates-rules.js";
export { shouldReload, withCap };
export async function applyPendingUpdateAtLaunch(opts = {}) {
    if (typeof __DEV__ !== "undefined" && __DEV__)
        return;
    let Updates;
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        Updates = require("expo-updates");
    }
    catch {
        return;
    }
    if (!Updates.isEnabled)
        return;
    try {
        const check = await withCap(Updates.checkForUpdateAsync(), opts.checkMs ?? 3000);
        if (!check || !check.isAvailable)
            return;
        const fetched = await withCap(Updates.fetchUpdateAsync(), opts.fetchMs ?? 8000);
        if (shouldReload(fetched, Updates.updateId))
            await Updates.reloadAsync();
    }
    catch {
        /* fall through to a normal launch */
    }
}
