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

export function shellHeaders(shell: HeaderShell, platform: string, token: string | null | undefined, json = false): Record<string, string> {
  const h: Record<string, string> = { [shell.shellHeader]: platform };
  if (json) h["Content-Type"] = "application/json";
  if (token) {
    h.Authorization = `Bearer ${token}`;
    if (shell.sendXAuthToken) h["x-auth-token"] = token;
  }
  return h;
}

export type FetchShell = Pick<ShellConfig, "apiUrl" | "shellHeader" | "sendXAuthToken" | "auth">;

/** fetch(`${apiUrl}${path}`) with the shell + auth headers. */
export async function shellFetch(
  shell: FetchShell,
  platform: string,
  path: string,
  init: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<Response> {
  const token = init.token !== undefined ? init.token : await shell.auth.getAccessToken().catch(() => null);
  const hasBody = init.body !== undefined;
  return fetch(`${shell.apiUrl}${path}`, {
    method: init.method ?? (hasBody ? "POST" : "GET"),
    headers: shellHeaders(shell, platform, token, hasBody),
    body: hasBody ? JSON.stringify(init.body) : undefined,
  });
}
