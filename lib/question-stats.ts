// Per-question statistics of classic exam attempts: how often each question
// is answered wrongly and which wrong option draws students away.
import { scoreQuestion, toOriginalIndices } from "./scoring";

export interface StatQuestion {
  id: number; type: string; points: number; correctAnswers: number[]; options: string[];
}
export interface StatAttempt {
  answers: Record<string, number[]>;      // display-space indices
  questionOrder: number[];
  optionOrders: Record<string, number[]>;
}

export interface QuestionStat {
  id: number;
  seen: number;       // in how many attempts the question was given
  unanswered: number;
  correct: number;    // full points
  partial: number;    // some points (multiple choice)
  wrong: number;      // no points, answered
  wrongPct: number;   // (wrong + partial + unanswered) / seen
  picks: number[];    // per original option: how many students chose it
  /** a wrong option chosen more often than the least chosen correct one */
  trap: { option: number; picks: number } | null;
  flags: ("hard" | "easy" | "trap" | "unanswered")[];
}

/** Enough answers to say something about a question */
export const MIN_SEEN = 5;

export function questionStats(qs: StatQuestion[], attempts: StatAttempt[]): QuestionStat[] {
  const byId = new Map(qs.map((q) => [q.id, q]));
  const stats = new Map<number, QuestionStat>();
  for (const q of qs) {
    stats.set(q.id, { id: q.id, seen: 0, unanswered: 0, correct: 0, partial: 0, wrong: 0, wrongPct: 0,
      picks: q.options.map(() => 0), trap: null, flags: [] });
  }
  for (const a of attempts) {
    for (const id of a.questionOrder) {
      const q = byId.get(id); const s = stats.get(id);
      if (!q || !s) continue;
      s.seen++;
      const given = a.answers[String(id)] ?? [];
      if (given.length === 0) { s.unanswered++; continue; }
      const order = a.optionOrders[String(id)] ?? q.options.map((_, i) => i);
      const original = toOriginalIndices(given, order);
      for (const o of original) if (o >= 0 && o < s.picks.length) s.picks[o]++;
      const earned = scoreQuestion(q.type, q.correctAnswers, original, q.points);
      if (earned >= q.points) s.correct++;
      else if (earned > 0) s.partial++;
      else s.wrong++;
    }
  }
  for (const s of stats.values()) {
    const q = byId.get(s.id)!;
    s.wrongPct = s.seen ? Math.round(((s.seen - s.correct) / s.seen) * 100) : 0;
    const correctSet = new Set(q.correctAnswers);
    const minCorrect = Math.min(...q.correctAnswers.map((c) => s.picks[c] ?? 0));
    let trap: QuestionStat["trap"] = null;
    s.picks.forEach((p, i) => {
      if (!correctSet.has(i) && p > 0 && p > minCorrect && (!trap || p > trap.picks)) trap = { option: i, picks: p };
    });
    s.trap = trap;
    if (s.seen >= MIN_SEEN) {
      if (s.wrongPct >= 70) s.flags.push("hard");
      if (s.wrongPct <= 5) s.flags.push("easy");
      if (s.trap) s.flags.push("trap");
      if (s.unanswered / s.seen >= 0.3) s.flags.push("unanswered");
    }
  }
  return [...stats.values()].filter((s) => s.seen > 0);
}
