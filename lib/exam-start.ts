import { db } from "./db";
import { exams, examQuestions, questions, questionGroups } from "./schema";
import { and, eq, or, isNull, inArray } from "drizzle-orm";
import { pickQuestions } from "./exam-pick";

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The active classic exam for a group: a group exam wins over a global one. */
export async function findActiveClassicExam(groupId: string | null) {
  const activeExams = await db
    .select()
    .from(exams)
    .where(and(
      eq(exams.isActive, true),
      eq(exams.kind, "classic"), // graded exams use /exams/[id] with per-student access
      isNull(exams.deletedAt),
      or(eq(exams.groupId, groupId ?? "___no_match___"), isNull(exams.groupId)),
    ));
  return activeExams.find((e) => e.groupId === groupId) ?? activeExams.find((e) => !e.groupId) ?? null;
}

/** Questions and option orders for a new classic exam session. */
export async function buildClassicSession(groupId: string | null) {
  const exam = await findActiveClassicExam(groupId);

  let poolIds: number[] = [];
  if (exam) {
    const rows = await db.select({ questionId: examQuestions.questionId })
      .from(examQuestions).where(eq(examQuestions.examId, exam.id));
    poolIds = rows.map((r) => r.questionId);
  } else if (groupId) {
    const rows = await db.select({ questionId: questionGroups.questionId })
      .from(questionGroups).where(eq(questionGroups.groupId, groupId));
    poolIds = rows.map((r) => r.questionId);
  }

  const poolRows = await db
    .select({ id: questions.id, options: questions.options, similarGroup: questions.similarGroup })
    .from(questions)
    .where(poolIds.length > 0
      ? and(inArray(questions.id, poolIds), isNull(questions.deletedAt))
      : isNull(questions.deletedAt)); // no exam: every live question, as before

  const shuffleQs = exam?.shuffleQuestions ?? true;
  const shuffleOpts = exam?.shuffleOptions ?? true;
  // keep the attach order stable when not shuffling
  const ordered = [...poolRows].sort((a, b) => a.id - b.id);
  const questionOrder = pickQuestions(ordered, exam?.questionCount ?? null, shuffleQs);

  const chosen = new Set(questionOrder);
  const optionOrders: Record<string, number[]> = {};
  for (const q of poolRows) {
    if (!chosen.has(q.id)) continue;
    const n = (JSON.parse(q.options) as string[]).length;
    const indices = Array.from({ length: n }, (_, i) => i);
    optionOrders[String(q.id)] = shuffleOpts ? shuffle(indices) : indices;
  }

  return { exam, examId: exam?.id ?? null, questionOrder, optionOrders };
}
