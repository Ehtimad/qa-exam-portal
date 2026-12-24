import { db } from "./db";
import { questions } from "./schema";
import { inArray } from "drizzle-orm";
import { questions as staticQuestions } from "./questions";
import { scoreQuestion } from "./scoring";

export interface BreakdownAttempt {
  answers: string;
  questionOrder: string | null;
  optionOrders: string | null;
  maxScore: number;
}

export interface Row {
  id: number;
  text: string;
  type: string;
  options: string[];
  correctAnswers: number[];
  points: number;
  explanation: string | null;
}

/** The questions of an attempt in the order the student saw them. */
export async function loadAttemptQuestions(attempt: BreakdownAttempt): Promise<{ rows: Row[]; optionOrders: Record<string, number[]> }> {
  const order: number[] = attempt.questionOrder ? JSON.parse(attempt.questionOrder) : [];
  const optionOrders: Record<string, number[]> = attempt.optionOrders ? JSON.parse(attempt.optionOrders) : {};

  if (order.length === 0) {
    // very old attempts: the fixed ISTQB list, options never shuffled
    return {
      rows: staticQuestions.map((q) => ({ ...q, explanation: null })),
      optionOrders: {},
    };
  }

  const dbQs = await db.select({
    id: questions.id, text: questions.text, type: questions.type, options: questions.options,
    correctAnswers: questions.correctAnswers, points: questions.points, explanation: questions.explanation,
  }).from(questions).where(inArray(questions.id, order));
  const byId = new Map(dbQs.map((q) => [q.id, q]));

  const rows = order.flatMap((id) => {
    const q = byId.get(id);
    if (!q) return [];
    return [{
      ...q,
      options: JSON.parse(q.options) as string[],
      correctAnswers: JSON.parse(q.correctAnswers) as number[],
    }];
  });
  return { rows, optionOrders };
}

/**
 * Per-question earned points on the attempt's own scale: attempts before the
 * 100-point system have maxScore = raw total (factor 1), newer ones maxScore = 100.
 */
export function scoreRows(rows: Row[], optionOrders: Record<string, number[]>, answers: Record<string, number[]>, maxScore: number) {
  const rawMax = rows.reduce((s, q) => s + q.points, 0);
  const factor = rawMax > 0 ? maxScore / rawMax : 1;
  const round = (n: number) => Math.round(n * 100) / 100;
  return rows.map((q) => {
    const optionOrder = optionOrders[String(q.id)] ?? q.options.map((_, i) => i);
    const given = (answers[String(q.id)] ?? []).map((di) => optionOrder[di] ?? di);
    const earned = scoreQuestion(q.type, q.correctAnswers, given, q.points);
    return {
      q,
      given,
      earned: round(earned * factor),
      points: round(q.points * factor),
      status: earned === q.points ? "correct" : earned > 0 ? "partial" : "wrong",
    } as const;
  });
}

