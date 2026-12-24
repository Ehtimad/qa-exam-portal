// Question selection and the 100-point scale for classic exams.

export interface PoolQuestion {
  id: number;
  similarGroup: string | null;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function groupKey(q: PoolQuestion): string {
  const g = q.similarGroup?.trim().toLowerCase();
  return g ? `g:${g}` : `q:${q.id}`; // a question without a group is its own group
}

/** Number of distinct similar groups: the most questions one student can get without two similar ones. */
export function countGroups(pool: PoolQuestion[]): number {
  return new Set(pool.map(groupKey)).size;
}

/**
 * Pick the questions for one student.
 * count null/0: every question in the pool (old behaviour).
 * count n: one random question from each of n random similar groups, so two
 * similar questions never reach the same student. When n equals the number of
 * groups, every student gets one question from every group.
 */
export function pickQuestions(pool: PoolQuestion[], count: number | null | undefined, shuffleOrder: boolean): number[] {
  if (!count || count <= 0) {
    const ids = pool.map((q) => q.id);
    return shuffleOrder ? shuffle(ids) : ids;
  }
  const groups = new Map<string, PoolQuestion[]>();
  for (const q of pool) {
    const k = groupKey(q);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(q);
  }
  const chosenGroups = shuffle([...groups.values()]).slice(0, count);
  const picked = chosenGroups.map((g) => g[Math.floor(Math.random() * g.length)]);
  if (shuffleOrder) return shuffle(picked.map((q) => q.id));
  // keep the pool's own order when shuffling is off
  const pickedIds = new Set(picked.map((q) => q.id));
  return pool.filter((q) => pickedIds.has(q.id)).map((q) => q.id);
}

export const EXAM_MAX_SCORE = 100;

/** Points of one question on the 100 scale, given the raw total of the student's questions. */
export function scaledPoints(points: number, rawMax: number, maxScore = EXAM_MAX_SCORE): number {
  if (rawMax <= 0) return 0;
  return Math.round((points * maxScore / rawMax) * 100) / 100;
}
