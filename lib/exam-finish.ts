// Ending a classic exam run: handed in by the student, closed when its time ran out,
// stopped by staff, or handed in again after staff reopened it.
import { db } from "./db";
import { examAttempts, examSessions, exams, questions } from "./schema";
import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { calculateExamScore, cleanExamAnswers } from "./scoring";
import { EXAM_MAX_SCORE } from "./exam-pick";
import { parseProctor, mergeProctor, type Proctor, type ClosedBy } from "./proctor";
import { logActivity } from "./activity";
import { deadlineFor, type ExamTimes } from "./exam-deadline";
export { deadlineFor, secondsLeft } from "./exam-deadline";

type Session = typeof examSessions.$inferSelect;

/** A late hand-in within this many seconds after the deadline still counts (slow network). */
export const GRACE_SECONDS = 60;

const OPEN = ["in_progress", "abandoned"];

export type Finished = { attemptId: string; score: number; maxScore: number; correct: number };

/**
 * Close one open session and write its result. The saved answers are used, with the
 * final ones from the browser on top. Runs once: a second call for the same session
 * (a double click, the auto-close racing the student's own hand-in) returns null.
 */
export async function finishSession(sessionId: string, opts: {
  answers?: Record<string, number[]>;
  tabSwitches?: number;
  proctor?: Partial<Proctor>;
  duration?: number;
  closedBy?: ClosedBy;
  actor?: { id: string; email?: string | null };
} = {}): Promise<Finished | null> {
  // take the session first, so nothing else can hand it in at the same time
  const [s] = await db.update(examSessions).set({ status: "submitted", leftAt: null })
    .where(and(eq(examSessions.id, sessionId), inArray(examSessions.status, OPEN)))
    .returning();
  if (!s) return null;

  try {
    return await writeResult(s, opts);
  } catch (e) {
    // give the session back, so the answers are not lost
    await db.update(examSessions).set({ status: "in_progress" }).where(eq(examSessions.id, s.id));
    throw e;
  }
}

async function writeResult(s: Session, opts: Parameters<typeof finishSession>[1] = {}): Promise<Finished> {
  const questionOrder: number[] = JSON.parse(s.questionOrder);
  const optionOrders: Record<string, number[]> = JSON.parse(s.optionOrders);
  const merged: Record<string, number[]> = { ...JSON.parse(s.answers), ...(opts.answers ?? {}) };
  const tabSwitches = Math.max(s.tabSwitches, opts.tabSwitches ?? 0);
  const proctor = mergeProctor(parseProctor(s.proctor), opts.proctor);
  if (opts.closedBy) proctor.closedBy = opts.closedBy;
  else delete proctor.closedBy;
  proctor.fastAnswers = proctor.fastAnswers.filter((id) => questionOrder.includes(id));

  const dbQs = await db.select({ id: questions.id, type: questions.type, points: questions.points, correctAnswers: questions.correctAnswers })
    .from(questions).where(inArray(questions.id, questionOrder));
  // 100-point scale, whatever the number of questions and their points
  const answers = cleanExamAnswers(merged, questionOrder, optionOrders, new Map(dbQs.map((q) => [q.id, q.type])));
  const rawMax = dbQs.reduce((sum, q) => sum + q.points, 0);
  const { score: rawScore, correctCount } = calculateExamScore(answers, questionOrder, optionOrders, dbQs);
  const score = rawMax > 0 ? Math.min(EXAM_MAX_SCORE, Math.round((rawScore * EXAM_MAX_SCORE / rawMax) * 100) / 100) : 0;
  const duration = Math.round(opts.duration ?? s.elapsedSeconds);

  const values = {
    answers: JSON.stringify(answers),
    score,
    maxScore: EXAM_MAX_SCORE,
    totalQuestions: questionOrder.length,
    correctAnswers: correctCount,
    tabSwitches,
    proctor: JSON.stringify(proctor),
    questionOrder: s.questionOrder,
    optionOrders: s.optionOrders,
    duration,
    completedAt: new Date(),
  };

  let attemptId: string;
  const [reopened] = s.reopenAttemptId
    ? await db.update(examAttempts).set(values).where(eq(examAttempts.id, s.reopenAttemptId)).returning({ id: examAttempts.id })
    : [];
  if (reopened) {
    attemptId = reopened.id;
  } else {
    const [row] = await db.insert(examAttempts).values({
      id: crypto.randomUUID(), userId: s.userId, examId: s.examId, startedAt: s.startedAt, ...values,
    }).returning({ id: examAttempts.id });
    attemptId = row.id;
  }

  await logActivity({
    actorId: opts.actor?.id ?? s.userId,
    actorEmail: opts.actor?.email ?? null,
    action: opts.closedBy === "staff" ? "exam.stop" : opts.closedBy === "time" ? "exam.autoclose" : reopened ? "exam.resubmit" : "exam.submit",
    targetType: "exam",
    targetId: s.examId ?? undefined,
    details: { score, maxScore: EXAM_MAX_SCORE, correct: correctCount, pct: Math.round(score), userId: s.userId },
  });

  return { attemptId, score, maxScore: EXAM_MAX_SCORE, correct: correctCount };
}

/**
 * Close every open session whose time is over (its deadline, or for an older session
 * without one the exam's end), with the answers saved so far. Cheap when there is
 * nothing to close; called where students and staff look at exams.
 */
export async function closeExpired(scope: { userId?: string } = {}): Promise<{ userId: string; attemptId: string }[]> {
  const cutoff = new Date(Date.now() - GRACE_SECONDS * 1000);
  const now = new Date();
  const due = await db.select({ id: examSessions.id, userId: examSessions.userId })
    .from(examSessions)
    .leftJoin(exams, eq(examSessions.examId, exams.id))
    .where(and(
      inArray(examSessions.status, OPEN),
      scope.userId ? eq(examSessions.userId, scope.userId) : undefined,
      or(
        and(isNotNull(examSessions.deadlineAt), lt(examSessions.deadlineAt, cutoff)),
        // sessions from before deadlines, or reopened ones never get the exam's end
        and(isNull(examSessions.deadlineAt), isNull(examSessions.reopenAttemptId), isNotNull(exams.endsAt), lt(exams.endsAt, now)),
      ),
    ))
    .limit(200);

  const out: { userId: string; attemptId: string }[] = [];
  for (const d of due) {
    try {
      const r = await finishSession(d.id, { closedBy: "time" });
      if (r) out.push({ userId: d.userId, attemptId: r.attemptId });
    } catch (e) { console.error("[closeExpired]", d.id, e); }
  }
  return out;
}

/** Give an older open session (from before deadlines) its deadline from the time it has left. */
export async function ensureDeadline(s: Session, exam: ExamTimes): Promise<Session> {
  if (s.deadlineAt || s.reopenAttemptId || !exam || (!exam.timeLimitMinutes && !exam.endsAt)) return s;
  const deadlineAt = deadlineFor(exam, s.elapsedSeconds);
  const [row] = await db.update(examSessions).set({ deadlineAt })
    .where(and(eq(examSessions.id, s.id), isNull(examSessions.deadlineAt))).returning();
  return row ?? s;
}

/** A reopened run of this attempt that is not handed in yet (the result stays hidden from the student meanwhile). */
export async function openReopen(attemptId: string): Promise<{ examId: string | null } | null> {
  const [row] = await db.select({ examId: examSessions.examId }).from(examSessions)
    .where(and(eq(examSessions.reopenAttemptId, attemptId), inArray(examSessions.status, OPEN))).limit(1);
  return row ?? null;
}

/** The student is back on the exam page: clear the "away" mark. */
export async function markBack(sessionId: string) {
  await db.update(examSessions).set({ leftAt: null, lastActiveAt: new Date() })
    .where(and(eq(examSessions.id, sessionId), isNotNull(examSessions.leftAt)));
}

/** The student left the exam page: mark the time once and count the exit. */
export async function markLeft(sessionId: string) {
  await db.update(examSessions).set({
    leftAt: new Date(),
    proctor: sql`jsonb_set(COALESCE(NULLIF(${examSessions.proctor}, '')::jsonb, '{}'::jsonb), '{pageExits}',
      to_jsonb(COALESCE((NULLIF(${examSessions.proctor}, '')::jsonb->>'pageExits')::int, 0) + 1))::text`,
  }).where(and(eq(examSessions.id, sessionId), isNull(examSessions.leftAt), eq(examSessions.status, "in_progress")));
}
