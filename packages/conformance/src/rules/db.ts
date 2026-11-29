import { checkDataCoverage } from "@allshift/platform/privacy";
import type { Ctx } from "../ctx";
import type { Finding, Rule } from "../types";

const IDENT = `(?:"[^"]+"|[A-Za-z_][\\w$]*)`;
const QNAME = `(?:${IDENT}\\.)?${IDENT}`;
const unq = (s: string) => s.replace(/"/g, "").toLowerCase();
const split = (q: string) => {
  const parts = unq(q).split(".");
  return parts.length === 2 ? { schema: parts[0], name: parts[1] } : { schema: "public", name: parts[0] };
};

/** Strip SQL comments so a commented-out statement never counts. */
function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

interface TableInfo {
  file: string;
  ownerCols: Set<string>;
  rls: boolean;
}

/** Replay the migrations in order: tables created / dropped / RLS enabled, with their uuid owner columns. */
export function replayMigrations(ctx: Ctx): Map<string, TableInfo> {
  const tables = new Map<string, TableInfo>();
  const createRe = new RegExp(`create\\s+(?:unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?(${QNAME})\\s*\\(`, "gi");
  const dropRe = new RegExp(`drop\\s+table\\s+(?:if\\s+exists\\s+)?(${QNAME}(?:\\s*,\\s*${QNAME})*)`, "gi");
  const rlsRe = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(${QNAME})\\s+enable\\s+row\\s+level\\s+security`, "gi");
  const renameRe = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(${QNAME})\\s+rename\\s+to\\s+(${IDENT})`, "gi");
  const addColRe = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(${QNAME})\\s+add\\s+column\\s+(?:if\\s+not\\s+exists\\s+)?(agent_id|owner_id|user_id)\\s+uuid`, "gi");
  for (const file of ctx.migrationFiles()) {
    const sql = stripComments(ctx.read(file));
    const events: Array<{ at: number; run: () => void }> = [];
    for (const m of sql.matchAll(createRe)) {
      const { schema, name } = split(m[1]);
      if (schema !== "public") continue;
      // The column list up to the matching close paren.
      let depth = 0;
      let i = (m.index ?? 0) + m[0].length - 1;
      const start = i;
      for (; i < sql.length; i++) {
        if (sql[i] === "(") depth++;
        else if (sql[i] === ")" && --depth === 0) break;
      }
      const body = sql.slice(start, i);
      const owners = new Set([...body.matchAll(/\b(agent_id|owner_id|user_id)\s+uuid\b/gi)].map((x) => x[1].toLowerCase()));
      events.push({ at: m.index ?? 0, run: () => { if (!tables.has(name)) tables.set(name, { file, ownerCols: owners, rls: false }); } });
    }
    for (const m of sql.matchAll(dropRe)) for (const q of m[1].split(",")) events.push({ at: m.index ?? 0, run: () => tables.delete(split(q.trim()).name) });
    for (const m of sql.matchAll(rlsRe)) events.push({ at: m.index ?? 0, run: () => { const t = tables.get(split(m[1]).name); if (t) t.rls = true; } });
    for (const m of sql.matchAll(renameRe)) events.push({ at: m.index ?? 0, run: () => { const from = split(m[1]).name; const t = tables.get(from); if (t) { tables.delete(from); tables.set(unq(m[2]), t); } } });
    for (const m of sql.matchAll(addColRe)) events.push({ at: m.index ?? 0, run: () => tables.get(split(m[1]).name)?.ownerCols.add(m[2].toLowerCase()) });
    events.sort((a, b) => a.at - b.at).forEach((e) => e.run());
  }
  return tables;
}

export const rlsEnabled: Rule = {
  id: "db/rls-enabled",
  title: "Every public table enables row level security",
  profiles: ["web"],
  severity: "error",
  why: "PostgREST exposes every public table to the anon key; a table without RLS is readable by anyone with the public key (FundShift check-rls lint).",
  run(ctx) {
    const files = ctx.migrationFiles();
    if (!files.length) return { findings: [], skipped: "no supabase/migrations" };
    const tables = replayMigrations(ctx);
    const findings: Finding[] = [...tables]
      .filter(([, t]) => !t.rls)
      .map(([name, t]) => ({ rule: "db/rls-enabled", file: t.file, message: `public.${name} never enables row level security`, fix: `Add \`alter table public.${name} enable row level security;\` (plus policies) in a new migration.` }));
    return { findings, info: [`${tables.size} public tables across ${files.length} migrations`] };
  },
};

export const deleteCascade: Rule = {
  id: "account/delete-cascade",
  title: "Foreign keys to the account cascade or set null",
  profiles: ["web"],
  severity: "warn",
  why: "A NO ACTION / RESTRICT key to auth.users makes account deletion fail half-way (App Store 5.1.1(v); AgentShift check-data-coverage).",
  run(ctx) {
    const files = ctx.migrationFiles();
    if (!files.length) return { findings: [], skipped: "no supabase/migrations" };
    const findings: Finding[] = [];
    const re = /references\s+auth\.users\s*(?:\(\s*id\s*\))?([^,;)]*)/gi;
    for (const file of files) {
      const sql = stripComments(ctx.read(file));
      for (const m of sql.matchAll(re)) {
        if (/on\s+delete\s+(?:cascade|set\s+null|set\s+default)/i.test(m[1])) continue;
        const line = sql.slice(0, m.index ?? 0).split("\n").length;
        findings.push({ rule: "account/delete-cascade", file, line, message: `references auth.users without ON DELETE CASCADE / SET NULL`, fix: "Add ON DELETE CASCADE (owned rows) or SET NULL (audit rows) in a new migration." });
      }
    }
    return { findings, info: ["static view of the migrations; a later ALTER may already fix a key — confirm with the live-schema check (checkDataCoverage)"] };
  },
};

export const exportCoverage: Rule = {
  id: "privacy/export-coverage",
  title: "Export my data covers every owned table (or says why not)",
  profiles: ["web"],
  severity: "error",
  why: "A right-of-access export that silently omits most of a person's data is not one (AgentShift 8663596).",
  run(ctx) {
    if (!ctx.opts.privacy) return { findings: [], skipped: "pass `privacy: { exportTables, excluded }` (the product's export map) to check it against the migrations" };
    if (!ctx.migrationFiles().length) return { findings: [], skipped: "no supabase/migrations" };
    const owned: Record<string, string[]> = {};
    for (const [name, t] of replayMigrations(ctx)) if (t.ownerCols.size) owned[name] = [...t.ownerCols];
    const problems = checkDataCoverage({ ownedTables: owned, exportTables: ctx.opts.privacy.exportTables, excluded: ctx.opts.privacy.excluded });
    return { findings: problems.map((p) => ({ rule: "privacy/export-coverage", file: "<privacy>", message: p, fix: "Export the table or exclude it with a reason in the product's data-export map." })) };
  },
};
