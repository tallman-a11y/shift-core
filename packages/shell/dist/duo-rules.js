/** Pure halves of ./duo (no React Native), re-exported from the root entry. */
export function decideCanvasHome(phoneDuo, tablet) {
    return phoneDuo || tablet;
}
export function tabletFrom(facts) {
    if (facts.deviceType === "tablet")
        return true;
    if (facts.deviceType === "phone")
        return false;
    if (facts.os === "ios")
        return !!facts.isPad;
    return Math.min(facts.width, facts.height) >= 600;
}
