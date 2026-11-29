/** Why the App Store plans didn't load, so the subscribe screen can say what happened (never an empty list). */
export declare class PlansLoadError extends Error {
    readonly reason: "no-connection" | "no-products" | "store-error";
    constructor(reason: "no-connection" | "no-products" | "store-error", message: string);
}
