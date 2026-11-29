/**
 * Next.js-only helpers (server components / route handlers). Kept in their own subpath
 * so the framework-free modules never import `next/*` — GroundShift's backend is a plain
 * Node server.
 *
 * Source: RealShift apps/web/lib/shell.server.ts = AgentShift src/lib/native-shell.server.ts.
 */
import { headers } from "next/headers";
import type { Shell } from "./shell";

/** Server components / route handlers: is this request from the native store shell? False when headers() is unavailable. */
export async function isStoreShell(shell: Pick<Shell, "isShellRequest">): Promise<boolean> {
  try {
    const h = await headers();
    return shell.isShellRequest(h);
  } catch {
    return false;
  }
}
