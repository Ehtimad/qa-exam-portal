import { db } from "./db";
import { exams, examItems, examAccess, examRuns, examSections } from "./schema";
import { and, asc, eq, isNull, lt } from "drizzle-orm";
import { parseItem, scoreRun, type GradedItem, type Answers } from "./graded";
import { canManageExams } from "./rbac";

export const SAVE_GRACE_MS = 60_000; // network slack after the deadline

type Sess = { user: { id: string; role: string } };

export async function getGradedExam(id: string) {
  const [exam] = await db.select().from(exams)
    .where(and(eq(exams.id, id), eq(exams.kind, "graded"), isNull(exams.deletedAt))).limit(1);
  return exam ?? null;
}

// Staff that may manage this exam: admin/manager any, teacher only own.
export async function getManagedExam(id: string, session: Sess | null) {
  if (!session || !canManageExams(session.user.role)) return { exam: null, status: 403 as const };
  const exam = await getGradedExam(id);
  if (!exam) return { exam: null, status: 404 as const };
  if (session.user.role === "teacher" && exam.teacherId !== session.user.id) return { exam: null, status: 403 as const };
  return { exam, status: 200 as const };
}

export async function loadItems(examId: string): Promise<GradedItem[]> {
  const rows = await db.select().from(examItems).where(eq(examItems.examId, examId)).orderBy(asc(examItems.position));
  return rows.map(parseItem);
}

export async function loadSections(examId: string): Promise<{ id: string; title: string; hint: string }[]> {
  const [row] = await db.select().from(examSections).where(eq(examSections.examId, examId)).limit(1);
  return row ? JSON.parse(row.sections) : [];
}

export async function getAccess(examId: string, userId: string): Promise<"view" | "take" | null> {
  const [row] = await db.select({ p: examAccess.permission }).from(examAccess)
    .where(and(eq(examAccess.examId, examId), eq(examAccess.userId, userId))).limit(1);
  return (row?.p as "view" | "take" | undefined) ?? null;
}

export async function getRun(examId: string, userId: string) {
  const [run] = await db.select().from(examRuns)
    .where(and(eq(examRuns.examId, examId), eq(examRuns.userId, userId))).limit(1);
  return run ?? null;
}

// Compute and store scores; closes the run. Used on submit and for expired runs.
export async function finalizeRun(runId: string, items: GradedItem[], status: "submitted" | "timeout", at: Date) {
  const [run] = await db.select().from(examRuns).where(eq(examRuns.id, runId)).limit(1);
  if (!run) return null;
  const answers: Answers = JSON.parse(run.answers);
  const manual: Record<string, number> = JSON.parse(run.manualScores);
  const sc = scoreRun(items, answers, manual);
  const auto = Object.fromEntries(Object.entries(sc.perItem).map(([k, v]) => [k, v.auto]));
  const values: Partial<typeof examRuns.$inferInsert> = {
    autoScores: JSON.stringify(auto), totalScore: sc.total, maxScore: sc.max,
  };
  if (run.status === "in_progress") { values.status = status; values.submittedAt = at; }
  await db.update(examRuns).set(values).where(eq(examRuns.id, runId));
  return sc;
}

// Runs whose time is over but the browser never submitted (closed tab, lost network).
export async function finalizeExpired(examId: string) {
  const now = new Date();
  const expired = await db.select({ id: examRuns.id, deadlineAt: examRuns.deadlineAt }).from(examRuns)
    .where(and(eq(examRuns.examId, examId), eq(examRuns.status, "in_progress"), lt(examRuns.deadlineAt, new Date(now.getTime() - SAVE_GRACE_MS))));
  if (!expired.length) return;
  const items = await loadItems(examId);
  for (const r of expired) await finalizeRun(r.id, items, "timeout", r.deadlineAt);
}

// Recompute the stored total after the teacher changes manual scores.
export async function recomputeRun(runId: string, examId: string) {
  const items = await loadItems(examId);
  const [run] = await db.select().from(examRuns).where(eq(examRuns.id, runId)).limit(1);
  if (!run) return null;
  const sc = scoreRun(items, JSON.parse(run.answers), JSON.parse(run.manualScores));
  await db.update(examRuns).set({ totalScore: sc.total, maxScore: sc.max }).where(eq(examRuns.id, runId));
  return sc;
}
