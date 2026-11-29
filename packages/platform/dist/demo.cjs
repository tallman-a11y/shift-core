'use strict';

// src/demo.ts
function isThrowawayDemo(input) {
  if (input.showcase) return true;
  if (!input.isDemo) return false;
  if (input.sharedDemo) return true;
  return !!input.demoPersona;
}
function canvasPersistence(throwaway, saved) {
  return { persist: !throwaway, savedSession: throwaway ? void 0 : saved };
}
var DEMO_PAYMENTS_MESSAGE = "Payments are disabled in the demo.";
async function demoPaymentsBlocked(db, userId, opts = {}) {
  const column = opts.column ?? "is_demo";
  try {
    const { data } = await db.from(opts.table ?? "profiles").select(column).eq(opts.idColumn ?? "id", userId).maybeSingle();
    if (!data?.[column]) return null;
  } catch {
    return null;
  }
  return Response.json({ error: DEMO_PAYMENTS_MESSAGE, demo: true }, { status: 403 });
}

exports.DEMO_PAYMENTS_MESSAGE = DEMO_PAYMENTS_MESSAGE;
exports.canvasPersistence = canvasPersistence;
exports.demoPaymentsBlocked = demoPaymentsBlocked;
exports.isThrowawayDemo = isThrowawayDemo;
