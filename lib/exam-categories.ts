import { db } from "./db";
import { examQuestions, questions } from "./schema";
import { and, eq, inArray, isNull, count, or } from "drizzle-orm";

export type CategoryTotal = { name: string; total: number; lectures: { lecture: number; total: number }[] };

/** A topic: one lecture of one category, written "ISTQB|3". */
export const topicKey = (category: string, lecture: number) => `${category}|${lecture}`;
export function parseTopic(key: string): { category: string; lecture: number } | null {
  const i = key.lastIndexOf("|");
  const lecture = parseInt(key.slice(i + 1), 10);
  return i > 0 && lecture >= 1 ? { category: key.slice(0, i), lecture } : null;
}

/** Question categories with how many live questions each has, per lecture too (a teacher: only their own). */
export async function categoryTotals(teacherId: string | null): Promise<CategoryTotal[]> {
  const rows = await db.select({ name: questions.category, lecture: questions.lectureId, total: count() }).from(questions)
    .where(teacherId ? and(isNull(questions.deletedAt), eq(questions.teacherId, teacherId)) : isNull(questions.deletedAt))
    .groupBy(questions.category, questions.lectureId);
  const by = new Map<string, CategoryTotal>();
  for (const r of rows) {
    const c = by.get(r.name) ?? { name: r.name, total: 0, lectures: [] };
    c.total += Number(r.total);
    c.lectures.push({ lecture: r.lecture, total: Number(r.total) });
    by.set(r.name, c);
  }
  for (const c of by.values()) c.lectures.sort((a, b) => a.lecture - b.lecture);
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** For each exam: how many of its live questions come from each topic ("ISTQB|3"). */
export async function examTopicCounts(examIds: string[]): Promise<Record<string, Record<string, number>>> {
  if (examIds.length === 0) return {};
  const rows = await db.select({ examId: examQuestions.examId, name: questions.category, lecture: questions.lectureId, n: count() })
    .from(examQuestions)
    .innerJoin(questions, eq(examQuestions.questionId, questions.id))
    .where(and(inArray(examQuestions.examId, examIds), isNull(questions.deletedAt)))
    .groupBy(examQuestions.examId, questions.category, questions.lectureId);
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.examId] ??= {})[topicKey(r.name, r.lecture)] = Number(r.n);
  return out;
}

/** Put every live question of the given topics into the exam and take the `remove` topics out. */
export async function applyExamTopics(examId: string, add: string[], remove: string[], teacherId: string | null) {
  const cond = (keys: string[]) => {
    const parts = keys.map(parseTopic).filter((t): t is NonNullable<typeof t> => !!t)
      .map((t) => and(eq(questions.category, t.category), eq(questions.lectureId, t.lecture)));
    return parts.length > 0 ? or(...parts) : undefined;
  };
  const rm = cond(remove);
  if (rm) {
    const ids = (await db.select({ id: questions.id }).from(questions).where(rm)).map((r) => r.id);
    for (let i = 0; i < ids.length; i += 500) {
      await db.delete(examQuestions).where(and(eq(examQuestions.examId, examId), inArray(examQuestions.questionId, ids.slice(i, i + 500))));
    }
  }
  const ad = cond(add);
  if (ad) {
    const want = (await db.select({ id: questions.id }).from(questions)
      .where(and(ad, isNull(questions.deletedAt), teacherId ? eq(questions.teacherId, teacherId) : undefined))).map((r) => r.id);
    const have = new Set((await db.select({ id: examQuestions.questionId }).from(examQuestions)
      .where(eq(examQuestions.examId, examId))).map((r) => r.id));
    const missing = want.filter((id) => !have.has(id));
    for (let i = 0; i < missing.length; i += 500) {
      await db.insert(examQuestions).values(missing.slice(i, i + 500).map((questionId) => ({ examId, questionId })));
    }
  }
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
