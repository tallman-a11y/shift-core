/**
 * Headers for every call to the product's web API. Pure: the platform is passed in.
 *
 * - `<shellHeader>: <platform>` on EVERY call, signed in or not: the web renders and
 *   answers commerce-free for the store app (App Store 3.1.3(f) / Play payments policy).
 * - `Authorization: Bearer <token>` (+ `x-auth-token`, which RealShift and AgentShift
 *   read) only when there is a session: never an empty "Bearer ".
 * Source: AgentShift build2/mobile lib/api.ts (RealShift lib/api.ts + the shell header).
 */
import type { ShellConfig } from "./config.js";
export type HeaderShell = Pick<ShellConfig, "shellHeader" | "sendXAuthToken">;
export declare function shellHeaders(shell: HeaderShell, platform: string, token: string | null | undefined, json?: boolean): Record<string, string>;
export type FetchShell = Pick<ShellConfig, "apiUrl" | "shellHeader" | "sendXAuthToken" | "auth">;
/** fetch(`${apiUrl}${path}`) with the shell + auth headers. */
export declare function shellFetch(shell: FetchShell, platform: string, path: string, init?: {
    method?: string;
    body?: unknown;
    token?: string | null;
}): Promise<Response>;
