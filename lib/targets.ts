import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// Several target groups or students are kept as a JSON array of ids in a text
// column; NULL means "everyone" (the old behaviour).

export function parseIds(v: string | null | undefined): string[] {
  if (!v) return [];
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  } catch { return []; }
}

/** Ids for the column: unique, and NULL when the list is empty. */
export function idsColumn(ids: unknown): string | null {
  if (!Array.isArray(ids)) return null;
  const u = [...new Set(ids.filter((x): x is string => typeof x === "string" && x.length > 0))];
  return u.length ? JSON.stringify(u) : null;
}

/** SQL: the JSON id list in `col` contains `id`. */
export function listHas(col: AnyPgColumn, id: string): SQL {
  return sql`(${col})::jsonb @> jsonb_build_array(${id}::text)`;
}
