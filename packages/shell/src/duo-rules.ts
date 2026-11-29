/** Pure halves of ./duo (no React Native), re-exported from the root entry. */
export function decideCanvasHome(phoneDuo: boolean, tablet: boolean): boolean {
  return phoneDuo || tablet;
}

export function tabletFrom(facts: { os: string; isPad?: boolean; width: number; height: number; deviceType?: "tablet" | "phone" | "other" | null }): boolean {
  if (facts.deviceType === "tablet") return true;
  if (facts.deviceType === "phone") return false;
  if (facts.os === "ios") return !!facts.isPad;
  return Math.min(facts.width, facts.height) >= 600;
}
