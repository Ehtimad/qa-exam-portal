import { db } from "./db";
import { exams, examQuestions, questions, questionGroups, examAttempts, examSessions } from "./schema";
import { and, eq, or, isNull, inArray, asc, desc, gte, sql } from "drizzle-orm";
import { pickQuestions } from "./exam-pick";
import { closeExpired, deadlineFor, ensureDeadline } from "./exam-finish";
import { parseIds } from "./targets";

type Exam = typeof exams.$inferSelect;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "open" | "not_started" | "ended": where now falls in the exam's optional time window. */
export function examWindowState(exam: Pick<Exam, "startsAt" | "endsAt">, now = new Date()): "open" | "not_started" | "ended" {
  if (exam.startsAt && now < exam.startsAt) return "not_started";
  if (exam.endsAt && now > exam.endsAt) return "ended";
  return "open";
}

/**
 * Active classic exams a student of this group can see: the group's own and the
 * global ones. An exam meant for chosen students only is left out for the others.
 */
export async function listClassicExamsForGroup(groupId: string | null, userId?: string): Promise<Exam[]> {
  const list = await db
    .select()
    .from(exams)
    .where(and(
      eq(exams.isActive, true),
      eq(exams.kind, "classic"), // graded exams use /exams/[id] with per-student access
      isNull(exams.deletedAt),
      groupId ? or(eq(exams.groupId, groupId), isNull(exams.groupId)) : isNull(exams.groupId),
    ))
    .orderBy(asc(exams.startsAt), asc(exams.createdAt));
  return list.filter((e) => {
    const only = parseIds(e.targetUsers);
    return only.length === 0 || (!!userId && only.includes(userId));
  });
}

/** Kept for callers that need one exam: the first open one, a group exam before a global one. */
export async function findActiveClassicExam(groupId: string | null) {
  const list = (await listClassicExamsForGroup(groupId)).filter((e) => examWindowState(e) === "open");
  return list.find((e) => e.groupId === groupId) ?? list.find((e) => !e.groupId) ?? null;
}

/**
 * Whether the user has already handed in this exam (examId null = the old exam-less flow).
 * Attempts saved before exams were recorded have no exam_id: such an attempt counts
 * for every exam that already existed when it was handed in.
 */
export async function hasAttempt(userId: string, examId: string | null): Promise<boolean> {
  if (!examId) {
    const [row] = await db.select({ id: examAttempts.id }).from(examAttempts)
      .where(and(eq(examAttempts.userId, userId), isNull(examAttempts.examId))).limit(1);
    return !!row;
  }
  const [exam] = await db.select({ createdAt: exams.createdAt }).from(exams).where(eq(exams.id, examId)).limit(1);
  const [row] = await db.select({ id: examAttempts.id }).from(examAttempts)
    .where(and(
      eq(examAttempts.userId, userId),
      or(
        eq(examAttempts.examId, examId),
        exam ? and(isNull(examAttempts.examId), gte(examAttempts.completedAt, exam.createdAt)) : sql`false`,
      ),
    ))
    .limit(1);
  return !!row;
}

/** Questions and option orders for a new session of one exam (null = old fallback pool). */
export async function buildClassicSession(groupId: string | null, exam: Exam | null) {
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
    .select({ id: questions.id, options: questions.options, similarGroup: questions.similarGroup, difficulty: questions.difficulty,
      category: questions.category, lectureId: questions.lectureId })
    .from(questions)
    .where(poolIds.length > 0
      ? and(inArray(questions.id, poolIds), isNull(questions.deletedAt))
      : isNull(questions.deletedAt)); // no exam: every live question, as before

  const shuffleQs = exam?.shuffleQuestions ?? true;
  const shuffleOpts = exam?.shuffleOptions ?? true;
  // the lecture key spreads a limited draw over every lecture of the exam
  const ordered = [...poolRows].sort((a, b) => a.id - b.id)
    .map((q) => ({ ...q, lecture: `${q.category}|${q.lectureId}` }));
  const questionOrder = pickQuestions(ordered, exam?.questionCount ?? null, shuffleQs, !!exam?.balanceDifficulty);

  const chosen = new Set(questionOrder);
  const optionOrders: Record<string, number[]> = {};
  for (const q of poolRows) {
    if (!chosen.has(q.id)) continue;
    const n = (JSON.parse(q.options) as string[]).length;
    const indices = Array.from({ length: n }, (_, i) => i);
    optionOrders[String(q.id)] = shuffleOpts ? shuffle(indices) : indices;
  }

  return { examId: exam?.id ?? null, questionOrder, optionOrders };
}

export type StartResult =
  | { ok: true; session: typeof examSessions.$inferSelect; exam: Exam | null; resumed: boolean }
  | { ok: false; status: number; error: string; closedAttemptId?: string };

/**
 * Resume the user's unfinished exam, or start the requested one.
 * A student may have one unfinished exam at a time, and hands in each exam once.
 * Without examId the first open exam the user has not taken is started.
 */
export async function startOrResumeClassic(user: { id: string; groupId: string | null }, examId?: string | null): Promise<StartResult> {
  // an exam whose time ran out while the student was away is closed now, with the saved answers
  const closed = await closeExpired({ userId: user.id });
  if (closed.length > 0) {
    return { ok: false, status: 410, error: "İmtahanın vaxtı bitdi: cavablarınız qeydə alındı", closedAttemptId: closed[0].attemptId };
  }

  const [existing] = await db.select().from(examSessions)
    .where(and(eq(examSessions.userId, user.id), eq(examSessions.status, "in_progress")))
    .limit(1);

  if (existing) {
    const [exam] = existing.examId ? await db.select().from(exams).where(eq(exams.id, existing.examId)).limit(1) : [];
    if (!examId || examId === existing.examId) return { ok: true, session: await ensureDeadline(existing, exam), exam: exam ?? null, resumed: true };
    return { ok: false, status: 409, error: `Əvvəlcə yarımçıq imtahanı bitirin${exam ? `: «${exam.title}»` : ""}` };
  }

  const list = await listClassicExamsForGroup(user.groupId, user.id);
  let exam: Exam | null = null;

  if (examId) {
    exam = list.find((e) => e.id === examId) ?? null;
    if (!exam) return { ok: false, status: 404, error: "İmtahan tapılmadı və ya sizin qrupunuz üçün deyil" };
    const state = examWindowState(exam);
    if (state === "not_started") return { ok: false, status: 403, error: "İmtahan hələ başlamayıb" };
    if (state === "ended") return { ok: false, status: 403, error: "İmtahanın vaxtı bitib" };
    if (await hasAttempt(user.id, exam.id)) return { ok: false, status: 409, error: "Siz bu imtahanda artıq iştirak etmisiniz" };
  } else {
    for (const e of list) {
      if (examWindowState(e) === "open" && !(await hasAttempt(user.id, e.id))) { exam = e; break; }
    }
    if (!exam) {
      // old flow without any exam: only when the group has no exams at all
      if (list.length > 0) return { ok: false, status: 404, error: "Sizin üçün açıq imtahan yoxdur" };
      if (await hasAttempt(user.id, null)) return { ok: false, status: 409, error: "Siz artıq imtahanda iştirak etmisiniz" };
    }
  }

  // An exam left with the old «Çıx» button was marked abandoned: continue it
  // with the same questions, answers and used time instead of starting over.
  const [left] = await db.select().from(examSessions)
    .where(and(
      eq(examSessions.userId, user.id), eq(examSessions.status, "abandoned"),
      exam ? eq(examSessions.examId, exam.id) : isNull(examSessions.examId),
    ))
    .orderBy(desc(examSessions.lastActiveAt))
    .limit(1);
  if (left) {
    const [session] = await db.update(examSessions).set({ status: "in_progress", lastActiveAt: new Date() })
      .where(eq(examSessions.id, left.id)).returning();
    return { ok: true, session: await ensureDeadline(session, exam), exam, resumed: true };
  }

  const built = await buildClassicSession(user.groupId, exam);
  if (built.questionOrder.length === 0) return { ok: false, status: 404, error: "İmtahan üçün sual tapılmadı" };

  const [session] = await db.insert(examSessions).values({
    id: crypto.randomUUID(),
    userId: user.id,
    examId: built.examId,
    questionOrder: JSON.stringify(built.questionOrder),
    optionOrders: JSON.stringify(built.optionOrders),
    answers: "{}",
    tabSwitches: 0,
    status: "in_progress",
    // a fixed end: the clock keeps running when the page is closed
    deadlineAt: deadlineFor(exam),
  }).returning();

  return { ok: true, session, exam, resumed: false };
}
