// Graded exams (exams.kind = "graded"): scoring, rubric matching, levels, sanitizing.
// Pure functions only — no DB access — so they are easy to test.

export type ItemType = "single" | "multiple" | "text" | "code";

export interface ItemOption { id: string; text: string }

export interface RubricCriterion {
  label: string;
  weight: number;
  // AND of OR-groups: every inner group must have at least one hit.
  // A keyword starting with "re:" is a regular expression (tested on normalized text).
  keywords: string[][];
}

export interface Rubric { guide?: string; criteria?: RubricCriterion[] }

export interface GradedItem {
  id: string;
  key: string;
  position: number;
  section: string;
  type: ItemType;
  text: string;
  code: string | null;
  topic: string | null;
  options: ItemOption[];
  correct: string[];
  points: number;
  rubric: Rubric | null;
  modelAnswer: string | null;
}

export type Answer = string | string[];
export type Answers = Record<string, Answer>;

export const round2 = (x: number) => Math.round(x * 100) / 100;
const roundHalf = (x: number) => Math.round(x * 2) / 2;

// ── Text normalization (Azerbaijani letters folded, case and spacing ignored) ──
const FOLD: Record<string, string> = { "ə": "e", "ı": "i", "İ": "i", "ö": "o", "ü": "u", "ş": "s", "ç": "c", "ğ": "g" };
export function normalize(s: string): string {
  return s
    .replace(/[əıİöüşçğ]/g, (c) => FOLD[c] ?? c)
    .toLowerCase()
    .replace(/[əıöüşçğ]/g, (c) => FOLD[c] ?? c)
    .replace(/\s+/g, " ")
    .trim();
}

function hit(text: string, keyword: string): boolean {
  if (keyword.startsWith("re:")) {
    try { return new RegExp(keyword.slice(3), "i").test(text); } catch { return false; }
  }
  const k = normalize(keyword);
  if (!k) return false;
  // also compare without spaces so "this.balance=balance" matches "this.balance = balance"
  return text.includes(k) || text.replace(/ /g, "").includes(k.replace(/ /g, ""));
}

export interface CriterionResult { label: string; weight: number; matched: boolean }

// Similarity-based score for open answers: the share of rubric criteria the answer covers.
export function rubricScore(answer: string, rubric: Rubric | null, points: number): { score: number; results: CriterionResult[] } {
  const criteria = rubric?.criteria ?? [];
  const text = normalize(answer ?? "");
  if (!text || criteria.length === 0) return { score: 0, results: criteria.map((c) => ({ label: c.label, weight: c.weight, matched: false })) };
  let total = 0, got = 0;
  const results = criteria.map((c) => {
    const w = c.weight > 0 ? c.weight : 1;
    total += w;
    const matched = c.keywords.length > 0 && c.keywords.every((group) => group.some((k) => hit(text, k)));
    if (matched) got += w;
    return { label: c.label, weight: w, matched };
  });
  return { score: total ? roundHalf((got / total) * points) : 0, results };
}

/**
 * A text answer that looks like a pasted list of the rubric's keywords instead of an
 * explanation (it would collect the automatic points without saying anything). Returns
 * the reason for the teacher, or null. Code answers are dense by nature and not checked.
 */
export function stuffingSuspect(answer: string, rubric: Rubric | null): string | null {
  const text = normalize(answer ?? "");
  const words = text.split(/[^a-z0-9_]+/).filter(Boolean);
  const criteria = rubric?.criteria ?? [];
  const matched = criteria.filter((c) => c.keywords.length > 0 && c.keywords.every((g) => g.some((k) => hit(text, k))));
  if (matched.length < 2 || words.length === 0) return null;
  const kw = new Set(criteria.flatMap((c) => c.keywords.flat()).filter((k) => !k.startsWith("re:"))
    .flatMap((k) => normalize(k).split(/[^a-z0-9_]+/)).filter(Boolean));
  const kwShare = words.filter((w) => kw.has(w)).length / words.length;
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  const repeated = [...counts.entries()].filter(([w, n]) => kw.has(w) && n >= 4).map(([w]) => w);
  const lines = answer.split(/[\n,;]+/).map((l) => l.trim()).filter(Boolean);
  const listLike = lines.length >= 3 && lines.every((l) => l.split(/\s+/).length <= 3);
  if (kwShare >= 0.6) return `Cavabın ${Math.round(kwShare * 100)}%-i açar sözlərdən ibarətdir: izah yoxdur`;
  if (listLike) return "Cavab cümlə deyil, söz siyahısıdır";
  if (repeated.length) return `Açar söz dəfələrlə təkrarlanır: ${repeated.slice(0, 3).join(", ")}`;
  return null;
}

// Closed questions. multiple: each wrong pick cancels one right pick, never below 0.
export function choiceScore(type: ItemType, answer: Answer | undefined, correct: string[], points: number): number {
  const picked = Array.isArray(answer) ? answer : answer ? [answer] : [];
  if (correct.length === 0) return 0;
  if (type === "single") return picked.length === 1 && picked[0] === correct[0] ? points : 0;
  const ok = new Set(correct);
  let right = 0, wrong = 0;
  for (const p of new Set(picked)) (ok.has(p) ? right++ : wrong++);
  return round2((Math.max(0, right - wrong) / ok.size) * points);
}

export function autoScore(item: GradedItem, answer: Answer | undefined): number {
  if (item.type === "single" || item.type === "multiple") return choiceScore(item.type, answer, item.correct, item.points);
  return rubricScore(typeof answer === "string" ? answer : "", item.rubric, item.points).score;
}

export function isAnswered(answer: Answer | undefined): boolean {
  if (answer === undefined || answer === null) return false;
  return Array.isArray(answer) ? answer.length > 0 : String(answer).trim().length > 0;
}

export interface RunScore {
  perItem: Record<string, { auto: number; manual: number | null; final: number; max: number }>;
  bySection: Record<string, { score: number; max: number }>;
  total: number;
  max: number;
  needsReview: number; // open answers not yet confirmed by the teacher
}

export function scoreRun(items: GradedItem[], answers: Answers, manual: Record<string, number>): RunScore {
  const perItem: RunScore["perItem"] = {};
  const bySection: RunScore["bySection"] = {};
  let total = 0, max = 0, needsReview = 0;
  for (const it of items) {
    const a = answers[it.id];
    const auto = autoScore(it, a);
    const m = manual[it.id];
    const hasManual = typeof m === "number" && Number.isFinite(m);
    const final = hasManual ? Math.min(it.points, Math.max(0, m)) : auto;
    if ((it.type === "text" || it.type === "code") && isAnswered(a) && !hasManual) needsReview++;
    perItem[it.id] = { auto, manual: hasManual ? m : null, final, max: it.points };
    bySection[it.section] ??= { score: 0, max: 0 };
    bySection[it.section].score = round2(bySection[it.section].score + final);
    bySection[it.section].max = round2(bySection[it.section].max + it.points);
    total += final; max += it.points;
  }
  return { perItem, bySection, total: round2(total), max: round2(max), needsReview };
}

export function levelOf(pct: number): { label: string; tone: "ok" | "info" | "warn" | "bad" } {
  if (pct >= 85) return { label: "Strong Junior", tone: "ok" };
  if (pct >= 70) return { label: "Junior", tone: "info" };
  if (pct >= 50) return { label: "Intern", tone: "warn" };
  return { label: "Hazır deyil", tone: "bad" };
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Question text allows a tiny safe subset of HTML. Everything is escaped first,
// then only bare tags (no attributes) from the allow-list are restored.
const ALLOWED = ["b", "i", "code", "ul", "ol", "li", "br", "p"];
export function safeHtml(src: string): string {
  const esc = src.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return esc.replace(/&lt;(\/?)([a-z]+)\s*\/?&gt;/gi, (m, slash: string, tag: string) =>
    ALLOWED.includes(tag.toLowerCase()) ? `<${slash}${tag.toLowerCase()}>` : m);
}

// ── DB row → typed item ──
export function parseItem(row: {
  id: string; key: string; position: number; section: string; type: string; text: string;
  code: string | null; topic: string | null; options: string; correct: string; points: number;
  rubric: string | null; modelAnswer: string | null;
}): GradedItem {
  return {
    ...row,
    type: row.type as ItemType,
    options: JSON.parse(row.options || "[]"),
    correct: JSON.parse(row.correct || "[]"),
    rubric: row.rubric ? JSON.parse(row.rubric) : null,
  };
}

// What a student may see of an item: no key, no rubric, no model answer.
export function studentView(item: GradedItem, optionOrder?: string[]) {
  const byId = new Map(item.options.map((o) => [o.id, o]));
  const options = (optionOrder ?? item.options.map((o) => o.id)).map((id) => byId.get(id)).filter(Boolean) as ItemOption[];
  return { id: item.id, section: item.section, type: item.type, html: safeHtml(item.text), code: item.code, points: item.points, options };
}

// Keep only answers that fit the item (valid option ids, size limits).
export function cleanAnswers(items: GradedItem[], raw: Record<string, unknown>): Answers {
  const out: Answers = {};
  const map = new Map(items.map((i) => [i.id, i]));
  for (const [id, v] of Object.entries(raw ?? {})) {
    const it = map.get(id);
    if (!it) continue;
    if (it.type === "single") {
      if (typeof v === "string" && it.options.some((o) => o.id === v)) out[id] = v;
    } else if (it.type === "multiple") {
      if (Array.isArray(v)) {
        const ids = [...new Set(v.filter((x): x is string => typeof x === "string" && it.options.some((o) => o.id === x)))];
        if (ids.length) out[id] = ids;
      }
    } else if (typeof v === "string" && v.trim()) {
      out[id] = v.slice(0, 20000);
    }
  }
  return out;
}

// ── Import format (exam_seed.json) ──
export interface SeedQuestion { id: string; type: string; points: number; topic?: string; text: string; code?: string; options?: ItemOption[] }
export interface SeedFile {
  title?: string;
  durationMin?: number;
  sections: { id: string; title: string; hint?: string; questions: SeedQuestion[] }[];
  key: Record<string, string | string[]>;
  rubric?: Record<string, Rubric | string>;
  model?: Record<string, string>;
}

const TYPE_MAP: Record<string, ItemType> = { single: "single", multi: "multiple", multiple: "multiple", text: "text", open: "text", code: "code" };

export function itemsFromSeed(seed: SeedFile): { items: Omit<GradedItem, "id">[]; sections: { id: string; title: string; hint: string }[]; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const items: Omit<GradedItem, "id">[] = [];
  const sections: { id: string; title: string; hint: string }[] = [];
  let pos = 0;
  if (!Array.isArray(seed?.sections)) return { items, sections, errors: ["'sections' massivi yoxdur"], warnings };
  const seen = new Set<string>();
  for (const s of seed.sections) {
    sections.push({ id: String(s.id), title: String(s.title ?? s.id), hint: String(s.hint ?? "") });
    for (const q of s.questions ?? []) {
      const type = TYPE_MAP[q.type];
      const key = String(q.id);
      if (!type) { errors.push(`${key}: naməlum tip '${q.type}'`); continue; }
      if (seen.has(key)) { errors.push(`${key}: təkrarlanan id`); continue; }
      seen.add(key);
      const points = Number(q.points);
      if (!(points > 0)) { errors.push(`${key}: bal düzgün deyil`); continue; }
      const options = (q.options ?? []).map((o) => ({ id: String(o.id), text: String(o.text) }));
      let correct: string[] = [];
      if (type === "single" || type === "multiple") {
        const k = seed.key?.[key];
        correct = Array.isArray(k) ? k.map(String) : k ? [String(k)] : [];
        if (!correct.length) errors.push(`${key}: cavab açarı yoxdur`);
        if (correct.some((c) => !options.some((o) => o.id === c))) errors.push(`${key}: açar variantlarda yoxdur`);
        if (type === "single" && correct.length !== 1) errors.push(`${key}: tək seçimli sualın bir cavabı olmalıdır`);
      }
      const r = seed.rubric?.[key];
      const rubric: Rubric | null = r === undefined ? null : typeof r === "string" ? { guide: r, criteria: [] } : r;
      if ((type === "text" || type === "code") && !(rubric?.criteria?.length)) warnings.push(`${key}: avtomatik qiymət üçün meyar (criteria) yoxdur — yalnız əl ilə qiymətləndiriləcək`);
      items.push({
        key, position: pos++, section: String(s.id), type, text: String(q.text ?? ""), code: q.code ?? null,
        topic: q.topic ?? null, options, correct, points, rubric, modelAnswer: seed.model?.[key] ?? null,
      });
    }
  }
  return { items, sections, errors, warnings };
}
