/** Why the App Store plans didn't load, so the subscribe screen can say what happened (never an empty list). */
export class PlansLoadError extends Error {
  readonly reason: "no-connection" | "no-products" | "store-error";
  constructor(reason: "no-connection" | "no-products" | "store-error", message: string) {
    super(message);
    this.name = "PlansLoadError";
    this.reason = reason;
  }
}
