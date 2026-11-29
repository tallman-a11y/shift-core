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
declare const REDACTED_COLUMNS: ReadonlySet<string>;
declare const REDACTED = "[redacted]";
/** A copy of the row with every credential column replaced. Pure. */
declare function redactRow<T extends Record<string, unknown>>(row: T, columns?: ReadonlySet<string>): T;
interface DataCoverageInput {
    /** table → its uuid owner columns (agent_id / owner_id / user_id …) from the live schema or migrations. */
    ownedTables: Record<string, string[]>;
    /** table → the column the export reads it by. */
    exportTables: Record<string, string>;
    /** table → why it is not in the export. */
    excluded: Record<string, string>;
    /** Foreign keys that point at the account (auth.users / the profile table). confdeltype: c/n/d ok; a/r block deletion. */
    accountForeignKeys?: Array<{
        table: string;
        column: string;
        references: string;
        onDelete: "c" | "n" | "d" | "a" | "r";
    }>;
}
/** Every coverage problem, or [] when the export and deletion are complete. Pure. */
declare function checkDataCoverage(input: DataCoverageInput): string[];

export { type DataCoverageInput, REDACTED, REDACTED_COLUMNS, checkDataCoverage, redactRow };
