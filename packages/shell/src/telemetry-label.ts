/** Pure half of ./telemetry (no React Native). */
/** One line for a settings footer: "1.1.1 · update 6bd2322e · Sep 27" or "1.1.1 · embedded build". */
export function formatBundleLabel(version: string | null | undefined, updateId: string | null | undefined, embedded: boolean, createdAt?: Date | null): string {
  const v = version ?? "?";
  if (!updateId || embedded) return `${v} · embedded build`;
  const when = createdAt ? createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  return `${v} · update ${updateId.slice(0, 8)}${when ? ` · ${when}` : ""}`;
}
