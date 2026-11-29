/**
 * Storage-path ownership (AgentShift audit 2026-11-26, C1/C2).
 *
 * Source: AgentShift origin/main src/lib/storage-owner.ts (97fca41). FundShift's copy is
 * still in progress on its fix wave; RealShift has none yet.
 *
 * Every private bucket keys objects as `<ownerId>/…`, and the service role signs or
 * downloads whatever path a row names. A row is user-writable through PostgREST, so a
 * row that names someone else's path would make the service role hand out someone
 * else's file. Pair this with a database check (a trigger / RLS) so neither side has
 * to be trusted alone.
 *
 * Pure.
 */

/** True when `path` is a storage key inside `ownerId`'s folder (and has no `..` hop). */
export function ownsStoragePath(ownerId: string | null | undefined, path: string | null | undefined): path is string {
  if (!ownerId || typeof path !== "string" || !path) return false;
  if (path.startsWith("/") || path.includes("\\")) return false;
  const parts = path.split("/");
  if (parts[0] !== ownerId || parts.length < 2) return false;
  return !parts.some((p) => p === ".." || p === "." || p === "");
}

export class ForeignPathError extends Error {
  constructor() {
    super("That file does not belong to this account.");
    this.name = "ForeignPathError";
  }
}

/** Throw unless the path is the owner's. Returns the path for chaining. */
export function assertOwnedPath(ownerId: string | null | undefined, path: string | null | undefined): string {
  if (!ownsStoragePath(ownerId, path)) throw new ForeignPathError();
  return path;
}

/** Every path in the list belongs to the owner (an empty list is fine). */
export function ownsAllStoragePaths(ownerId: string | null | undefined, paths: ReadonlyArray<string | null | undefined>): boolean {
  return paths.every((p) => p == null || ownsStoragePath(ownerId, p));
}
