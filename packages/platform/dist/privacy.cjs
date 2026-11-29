'use strict';

// src/privacy.ts
var REDACTED_COLUMNS = /* @__PURE__ */ new Set([
  "access_token",
  "refresh_token",
  "token",
  "token_hash",
  "signin_token",
  "validation_code",
  "push_token",
  "lead_intake_token_hash",
  "embedding",
  "password",
  "secret",
  "api_key"
]);
var REDACTED = "[redacted]";
function redactRow(row, columns = REDACTED_COLUMNS) {
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = columns.has(k) && v != null ? REDACTED : v;
  return out;
}
function checkDataCoverage(input) {
  const problems = [];
  for (const table of Object.keys(input.ownedTables).sort()) {
    if (!(table in input.exportTables) && !(table in input.excluded)) {
      problems.push(`owned table "${table}" (${input.ownedTables[table].join(", ")}) is neither exported nor excluded`);
    }
  }
  for (const [table, column] of Object.entries(input.exportTables)) {
    if (!input.ownedTables[table]?.includes(column)) problems.push(`export names ${table}.${column}, which is not an owner column of that table`);
  }
  for (const [table, why] of Object.entries(input.excluded)) {
    if (!why || why.trim().length < 10) problems.push(`excluded table "${table}" needs a written reason`);
  }
  for (const fk of input.accountForeignKeys ?? []) {
    if (fk.onDelete === "a" || fk.onDelete === "r") {
      problems.push(`${fk.table}.${fk.column} \u2192 ${fk.references} is ON DELETE ${fk.onDelete === "a" ? "NO ACTION" : "RESTRICT"}: account deletion would fail. Make it CASCADE or SET NULL.`);
    }
  }
  return problems;
}

exports.REDACTED = REDACTED;
exports.REDACTED_COLUMNS = REDACTED_COLUMNS;
exports.checkDataCoverage = checkDataCoverage;
exports.redactRow = redactRow;
