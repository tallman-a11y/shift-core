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
declare function ownsStoragePath(ownerId: string | null | undefined, path: string | null | undefined): path is string;
declare class ForeignPathError extends Error {
    constructor();
}
/** Throw unless the path is the owner's. Returns the path for chaining. */
declare function assertOwnedPath(ownerId: string | null | undefined, path: string | null | undefined): string;
/** Every path in the list belongs to the owner (an empty list is fine). */
declare function ownsAllStoragePaths(ownerId: string | null | undefined, paths: ReadonlyArray<string | null | undefined>): boolean;

export { ForeignPathError, assertOwnedPath, ownsAllStoragePaths, ownsStoragePath };
