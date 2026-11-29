/** Pure halves of ./updates (no native modules). */
export declare function withCap<T>(p: Promise<T>, ms: number): Promise<T | null>;
/** isNew is false when the background downloader already stored this update — still not the running bundle, so reload. */
export declare function shouldReload(fetched: {
    isNew?: boolean;
    manifest?: unknown;
} | null, runningUpdateId: string | null | undefined): boolean;
