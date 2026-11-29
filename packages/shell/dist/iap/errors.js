/** Why the App Store plans didn't load, so the subscribe screen can say what happened (never an empty list). */
export class PlansLoadError extends Error {
    reason;
    constructor(reason, message) {
        super(message);
        this.name = "PlansLoadError";
        this.reason = reason;
    }
}
