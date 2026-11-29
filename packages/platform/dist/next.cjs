'use strict';

var headers = require('next/headers');

// src/next.ts
async function isStoreShell(shell) {
  try {
    const h = await headers.headers();
    return shell.isShellRequest(h);
  } catch {
    return false;
  }
}

exports.isStoreShell = isStoreShell;
