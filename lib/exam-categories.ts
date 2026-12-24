import { db } from "./db";
import { examQuestions, questions } from "./schema";
import { and, eq, inArray, isNull, count } from "drizzle-orm";

/** Question categories with how many live questions each has (a teacher: only their own). */
export async function categoryTotals(teacherId: string | null): Promise<{ name: string; total: number }[]> {
  const rows = await db.select({ name: questions.category, total: count() }).from(questions)
    .where(teacherId ? and(isNull(questions.deletedAt), eq(questions.teacherId, teacherId)) : isNull(questions.deletedAt))
    .groupBy(questions.category);
  return rows.map((r) => ({ name: r.name, total: Number(r.total) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** For each exam: how many of its live questions come from each category. */
export async function examCategoryCounts(examIds: string[]): Promise<Record<string, Record<string, number>>> {
  if (examIds.length === 0) return {};
  const rows = await db.select({ examId: examQuestions.examId, name: questions.category, n: count() })
    .from(examQuestions)
    .innerJoin(questions, eq(examQuestions.questionId, questions.id))
    .where(and(inArray(examQuestions.examId, examIds), isNull(questions.deletedAt)))
    .groupBy(examQuestions.examId, questions.category);
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.examId] ??= {})[r.name] = Number(r.n);
  return out;
}

/**
 * Put every live question of the given categories into the exam (no duplicates),
 * and take the questions of `remove` categories out of it.
 */
export async function applyExamCategories(examId: string, add: string[], remove: string[], teacherId: string | null) {
  const scope = (cats: string[]) => and(
    inArray(questions.category, cats), isNull(questions.deletedAt),
    teacherId ? eq(questions.teacherId, teacherId) : undefined,
  );
  if (remove.length > 0) {
    const ids = (await db.select({ id: questions.id }).from(questions).where(inArray(questions.category, remove))).map((r) => r.id);
    if (ids.length > 0) {
      await db.delete(examQuestions).where(and(eq(examQuestions.examId, examId), inArray(examQuestions.questionId, ids)));
    }
  }
  if (add.length > 0) {
    const want = (await db.select({ id: questions.id }).from(questions).where(scope(add))).map((r) => r.id);
    const have = new Set((await db.select({ id: examQuestions.questionId }).from(examQuestions)
      .where(eq(examQuestions.examId, examId))).map((r) => r.id));
    const missing = want.filter((id) => !have.has(id));
    for (let i = 0; i < missing.length; i += 500) {
      await db.insert(examQuestions).values(missing.slice(i, i + 500).map((questionId) => ({ examId, questionId })));
    }
  }
}
