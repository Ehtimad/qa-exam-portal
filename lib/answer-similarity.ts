// Pairs of students in one exam whose wrong answers match: the same wrong option on the
// same questions is rarely chance (right answers match anyway, so they are not counted).
import { scoreQuestion, toOriginalIndices } from "./scoring";
import type { StatQuestion } from "./question-stats";

export interface SimAttempt {
  id: string; userId: string;
  answers: Record<string, number[]>; questionOrder: number[]; optionOrders: Record<string, number[]>;
  startIp?: string | null;
}
export interface SimilarPair {
  a: string; b: string;            // attempt ids
  common: number;                  // questions both were given
  sameWrong: number;               // both wrong with exactly the same choice
  eitherWrong: number;             // questions at least one of them got wrong (of the common ones)
  share: number;                   // sameWrong / eitherWrong, 0..100
  questionIds: number[];           // the matching wrong questions
}

/** At least this many identical wrong answers, and this share of all their wrong ones, count. */
export const MIN_SAME_WRONG = 3;
export const MIN_SHARE = 50;

/** key of a wrong answer (original option indices) or null when right or empty */
function wrongKeys(a: SimAttempt, byId: Map<number, StatQuestion>): Map<number, string | null> {
  const out = new Map<number, string | null>();
  for (const id of a.questionOrder) {
    const q = byId.get(id);
    if (!q) continue;
    const given = a.answers[String(id)] ?? [];
    if (given.length === 0) { out.set(id, null); continue; }
    const original = toOriginalIndices(given, a.optionOrders[String(id)] ?? q.options.map((_, i) => i));
    const right = scoreQuestion(q.type, q.correctAnswers, original, q.points) >= q.points;
    out.set(id, right ? null : [...new Set(original)].sort((x, y) => x - y).join(","));
  }
  return out;
}

export function similarPairs(qs: StatQuestion[], attempts: SimAttempt[]): SimilarPair[] {
  const byId = new Map(qs.map((q) => [q.id, q]));
  const keys = attempts.map((a) => wrongKeys(a, byId));
  const out: SimilarPair[] = [];
  for (let i = 0; i < attempts.length; i++) {
    for (let j = i + 1; j < attempts.length; j++) {
      if (attempts[i].userId === attempts[j].userId) continue;
      let common = 0, sameWrong = 0, eitherWrong = 0;
      const questionIds: number[] = [];
      for (const [id, ka] of keys[i]) {
        if (!keys[j].has(id)) continue;
        common++;
        const kb = keys[j].get(id) ?? null;
        if (ka !== null || kb !== null) eitherWrong++;
        if (ka !== null && ka === kb) { sameWrong++; questionIds.push(id); }
      }
      const share = eitherWrong ? Math.round((sameWrong / eitherWrong) * 100) : 0;
      if (sameWrong >= MIN_SAME_WRONG && share >= MIN_SHARE) {
        out.push({ a: attempts[i].id, b: attempts[j].id, common, sameWrong, eitherWrong, share, questionIds });
      }
    }
  }
  return out.sort((x, y) => y.sameWrong - x.sameWrong || y.share - x.share);
}
