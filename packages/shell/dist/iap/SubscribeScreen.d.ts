import type { ShellConfig } from "../config.js";
import { type CurrentPlan } from "./plans.js";
export type SubscribeScreenProps = {
    shell: ShellConfig;
    /**
     * The account's current plan. Default: iap.statusPath (AgentShift) when configured.
     * Return null when the account couldn't be checked (shows "Couldn't reach …" + Try again).
     */
    loadCurrent?: () => Promise<CurrentPlan | null>;
    /** Plan group to show (RealShift "owner" | "contractor"). Default: the `group` search param, else all plans. */
    group?: string | null;
    /** Header title. Default iap.title. */
    title?: string;
};
export declare function SubscribeScreen({ shell, loadCurrent, group, title }: SubscribeScreenProps): import("react/jsx-runtime").JSX.Element;
export default SubscribeScreen;
