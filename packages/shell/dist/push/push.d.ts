export type PushShell = {
    apiUrl: string;
    auth: {
        getAccessToken(): Promise<string | null>;
    };
    shellHeader?: string;
    paths: {
        pushToken: string;
    };
};
/** Foreground presentation: banner + list entry, default sound, never the badge (nothing clears it). */
export declare function setForegroundPresentation(): void;
export type RegisterResult = {
    ok: boolean;
    status?: number;
    reason?: "simulator" | "denied" | "no-token" | "signed-out" | "error";
};
export declare function registerForPush(shell: PushShell, opts?: {
    token?: string | null;
}): Promise<RegisterResult>;
export type PushTapsOptions = {
    /** Resolves once the home redirect settled; taps wait for it so a cold-start replace() can't clobber them. */
    ready: Promise<void>;
    onTap: (data: Record<string, unknown> | undefined) => void;
    /** Clear delivered notifications + the badge whenever the app foregrounds. Default false. */
    clearOnForeground?: boolean;
    /** Cold-start freshness window. Default 5 minutes. */
    freshMs?: number;
};
export declare function usePushTaps({ ready, onTap, clearOnForeground, freshMs }: PushTapsOptions): void;
/** A promise you resolve once the home redirect settled (pass `.promise` as usePushTaps `ready`). */
export declare function createReadySignal(): {
    promise: Promise<void>;
    resolve: () => void;
};
