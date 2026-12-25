import { db } from "./db";
import { exams } from "./schema";
import { eq } from "drizzle-orm";

import type { RevealAnswers } from "./reveal-options";
export type { RevealAnswers };

type ExamForReveal = { revealAnswers: string | null; isActive: boolean; endsAt: Date | null; deletedAt: Date | null };

/**
 * Whether a student may see the right answers of an attempt now. "end": the exam is
 * over for everyone — its end time has passed, or it is switched off or deleted.
 */
export function answersOpen(exam: ExamForReveal | null | undefined, now = new Date()): boolean {
  if (!exam) return true; // the old single test without an exam row
  const mode = (exam.revealAnswers ?? "end") as RevealAnswers;
  if (mode === "submit") return true;
  if (mode === "never") return false;
  if (exam.deletedAt || !exam.isActive) return true;
  return !!exam.endsAt && exam.endsAt.getTime() <= now.getTime();
}

/** answersOpen for the exam of an attempt. */
export async function answersOpenFor(examId: string | null): Promise<boolean> {
  if (!examId) return true;
  const [exam] = await db.select({ revealAnswers: exams.revealAnswers, isActive: exams.isActive, endsAt: exams.endsAt, deletedAt: exams.deletedAt })
    .from(exams).where(eq(exams.id, examId)).limit(1);
  return answersOpen(exam);
}

export const HIDDEN_NOTE: Record<RevealAnswers, string> = {
  end: "Düzgün cavablar imtahan bütün tələbələr üçün bitəndən sonra burada açılacaq.",
  never: "Bu imtahanda düzgün cavablar göstərilmir: yalnız bal açıqdır.",
  submit: "",
};
