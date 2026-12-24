// Question selection and the 100-point scale for classic exams.

export interface PoolQuestion {
  id: number;
  similarGroup: string | null;
  difficulty?: string | null; // "easy" | "medium" | "hard"
}

export const LEVELS = ["easy", "medium", "hard"] as const;
export type Level = (typeof LEVELS)[number];
const levelOf = (d: string | null | undefined): Level => (LEVELS as readonly string[]).includes(d ?? "") ? d as Level : "medium";

/** How n questions split over easy / medium / hard: equal thirds, the rest to medium, then easy. */
export function levelTargets(n: number): Record<Level, number> {
  const base = Math.floor(n / 3), rest = n % 3;
  return { easy: base + (rest >= 2 ? 1 : 0), medium: base + (rest >= 1 ? 1 : 0), hard: base };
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
export function pickQuestions(pool: PoolQuestion[], count: number | null | undefined, shuffleOrder: boolean, balance = false): number[] {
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
  const picked = balance ? pickBalanced([...groups.values()], count) : shuffle([...groups.values()]).slice(0, count)
    .map((g) => g[Math.floor(Math.random() * g.length)]);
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

/**
 * Difficulty balance: the same number of easy, medium and hard questions for
 * every student (see levelTargets). A similar group counts at the level most
 * of its questions have. A level with too few groups is topped up from the others.
 */
function pickBalanced(groups: PoolQuestion[][], count: number): PoolQuestion[] {
  const byLevel: Record<Level, PoolQuestion[][]> = { easy: [], medium: [], hard: [] };
  const levelOfGroup = (g: PoolQuestion[]): Level => {
    const n: Record<Level, number> = { easy: 0, medium: 0, hard: 0 };
    for (const q of g) n[levelOf(q.difficulty)]++;
    return LEVELS.reduce((best, l) => (n[l] > n[best] ? l : best), levelOf(g[0].difficulty));
  };
  for (const g of groups) byLevel[levelOfGroup(g)].push(g);
  for (const l of LEVELS) byLevel[l] = shuffle(byLevel[l]);

  const n = Math.min(count, groups.length);
  const target = levelTargets(n);
  const chosen: { g: PoolQuestion[]; level: Level }[] = [];
  for (const l of LEVELS) chosen.push(...byLevel[l].splice(0, target[l]).map((g) => ({ g, level: l })));
  // top up from whatever is left, when a level ran short
  const left = shuffle(LEVELS.flatMap((l) => byLevel[l].map((g) => ({ g, level: l }))));
  chosen.push(...left.slice(0, n - chosen.length));

  return chosen.map(({ g, level }) => {
    const same = g.filter((q) => levelOf(q.difficulty) === level);
    const from = same.length ? same : g;
    return from[Math.floor(Math.random() * from.length)];
  });
}
