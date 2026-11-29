import { shouldReload, withCap } from "./updates-rules.js";
export { shouldReload, withCap };
export declare function applyPendingUpdateAtLaunch(opts?: {
    checkMs?: number;
    fetchMs?: number;
}): Promise<void>;
