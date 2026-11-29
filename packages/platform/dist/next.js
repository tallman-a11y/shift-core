import { headers } from 'next/headers';

// src/next.ts
async function isStoreShell(shell) {
  try {
    const h = await headers();
    return shell.isShellRequest(h);
  } catch {
    return false;
  }
}

export { isStoreShell };
