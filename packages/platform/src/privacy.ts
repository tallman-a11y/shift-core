/**
 * "Export my data" coverage and "Delete my account" reachability — the pure checks.
 *
 * Source: AgentShift build2/infra scripts/check-data-coverage.mjs + src/lib/data-export.ts
 * (8663596). A right-of-access export that silently omits two thirds of a person's data
 * is not one: every public table with an owner column is either EXPORTED or EXCLUDED
 * with a reason, and every foreign key to the account is ON DELETE CASCADE / SET NULL
 * so account deletion (App Store 5.1.1(v)) can never fail half-way.
 *
 * The live-schema read stays a product script (it needs the Supabase Management API
 * token); it feeds the rows to checkDataCoverage. @allshift/conformance also runs the same
 * check statically over supabase/migrations when a product declares its export map.
 */

/** Credential / bulk machine columns never written into an export. */
export const REDACTED_COLUMNS: ReadonlySet<string> = new Set([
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
  "api_key",
]);

export const REDACTED = "[redacted]";

/** A copy of the row with every credential column replaced. Pure. */
export function redactRow<T extends Record<string, unknown>>(row: T, columns: ReadonlySet<string> = REDACTED_COLUMNS): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = columns.has(k) && v != null ? REDACTED : v;
  return out as T;
}

export interface DataCoverageInput {
  /** table → its uuid owner columns (agent_id / owner_id / user_id …) from the live schema or migrations. */
  ownedTables: Record<string, string[]>;
  /** table → the column the export reads it by. */
  exportTables: Record<string, string>;
  /** table → why it is not in the export. */
  excluded: Record<string, string>;
  /** Foreign keys that point at the account (auth.users / the profile table). confdeltype: c/n/d ok; a/r block deletion. */
  accountForeignKeys?: Array<{ table: string; column: string; references: string; onDelete: "c" | "n" | "d" | "a" | "r" }>;
}

/** Every coverage problem, or [] when the export and deletion are complete. Pure. */
export function checkDataCoverage(input: DataCoverageInput): string[] {
  const problems: string[] = [];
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
      problems.push(`${fk.table}.${fk.column} → ${fk.references} is ON DELETE ${fk.onDelete === "a" ? "NO ACTION" : "RESTRICT"}: account deletion would fail. Make it CASCADE or SET NULL.`);
    }
  }
  return problems;
}
