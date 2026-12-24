import { db } from "./db";
import { exams } from "./schema";
import { inArray } from "drizzle-orm";
import { getPassPct } from "./settings";

// Each exam has its own pass mark; an exam without one, and an old attempt
// without an exam, use the default (70 unless changed).

export function validPassPct(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

/** A lookup examId -> pass mark for the given exams (one query). */
export async function passPctLookup(examIds: (string | null | undefined)[]): Promise<(examId: string | null | undefined) => number> {
  const fallback = await getPassPct();
  const ids = [...new Set(examIds.filter((x): x is string => !!x))];
  const rows = ids.length ? await db.select({ id: exams.id, passPct: exams.passPct }).from(exams).where(inArray(exams.id, ids)) : [];
  const map = new Map(rows.map((r) => [r.id, validPassPct(r.passPct) ?? fallback]));
  return (id) => (id ? map.get(id) ?? fallback : fallback);
}

/** The pass mark of one exam. */
export async function passPctFor(examId: string | null | undefined): Promise<number> {
  return (await passPctLookup([examId]))(examId);
}

/** The same lookup for every exam (the exams table is small). */
export async function passPctLookupAll(): Promise<(examId: string | null | undefined) => number> {
  const fallback = await getPassPct();
  const rows = await db.select({ id: exams.id, passPct: exams.passPct }).from(exams);
  const map = new Map(rows.map((r) => [r.id, validPassPct(r.passPct) ?? fallback]));
  return (id) => (id ? map.get(id) ?? fallback : fallback);
}
