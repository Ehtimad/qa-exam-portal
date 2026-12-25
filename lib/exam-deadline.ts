// When a classic exam run closes by itself (no database: used by tests too).

export type ExamTimes = { timeLimitMinutes: number | null; endsAt: Date | null } | null | undefined;

/**
 * When the exam closes by itself: now + the time still left, never past the exam's end.
 * null: no time limit and no end time.
 */
export function deadlineFor(exam: ExamTimes, usedSeconds = 0, now = new Date()): Date | null {
  const byLimit = exam?.timeLimitMinutes
    ? new Date(now.getTime() + Math.max(0, exam.timeLimitMinutes * 60 - usedSeconds) * 1000)
    : null;
  const end = exam?.endsAt ?? null;
  if (byLimit && end) return byLimit < end ? byLimit : end;
  return byLimit ?? end;
}

/** Seconds left until the deadline (null: no deadline). */
export function secondsLeft(deadline: Date | null, now = new Date()): number | null {
  return deadline ? Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000)) : null;
}
