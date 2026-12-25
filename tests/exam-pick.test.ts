import { test } from "node:test";
import assert from "node:assert/strict";
import { pickQuestions, countGroups, scaledPoints, levelTargets } from "../lib/exam-pick";

const pool = [
  { id: 1, similarGroup: "A" }, { id: 2, similarGroup: "A" }, { id: 3, similarGroup: "a " },
  { id: 4, similarGroup: "B" }, { id: 5, similarGroup: "B" },
  { id: 6, similarGroup: null }, { id: 7, similarGroup: "" },
];

test("countGroups treats each ungrouped question as its own group", () => {
  assert.equal(countGroups(pool), 4); // A, B, 6, 7
});

test("no count gives every question", () => {
  assert.deepEqual(pickQuestions(pool, null, false), [1, 2, 3, 4, 5, 6, 7]);
});

test("never two questions of the same group, one from every group when count = groups", () => {
  for (let run = 0; run < 200; run++) {
    const ids = pickQuestions(pool, 4, true);
    assert.equal(ids.length, 4);
    const groups = ids.map((id) => pool.find((q) => q.id === id)!.similarGroup?.trim().toLowerCase() || `q${id}`);
    assert.equal(new Set(groups).size, 4);
  }
});

test("count above the group number is capped", () => {
  assert.equal(pickQuestions(pool, 30, true).length, 4);
});

test("scaled points add up to 100", () => {
  const pts = [3, 5, 3, 5, 3];
  const raw = pts.reduce((a, b) => a + b, 0);
  const sum = pts.reduce((a, p) => a + scaledPoints(p, raw), 0);
  assert.ok(Math.abs(sum - 100) < 0.05);
});

const levels = ["easy", "medium", "hard"];
const big = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, similarGroup: null, difficulty: levels[i % 3] }));

test("levelTargets splits evenly, the rest to medium then easy", () => {
  assert.deepEqual(levelTargets(9), { easy: 3, medium: 3, hard: 3 });
  assert.deepEqual(levelTargets(10), { easy: 3, medium: 4, hard: 3 });
  assert.deepEqual(levelTargets(11), { easy: 4, medium: 4, hard: 3 });
});

test("balance gives every student the same number per level", () => {
  for (let run = 0; run < 100; run++) {
    const ids = pickQuestions(big, 10, true, true);
    assert.equal(ids.length, 10);
    const n = { easy: 0, medium: 0, hard: 0 } as Record<string, number>;
    for (const id of ids) n[big[id - 1].difficulty]++;
    assert.deepEqual(n, { easy: 3, medium: 4, hard: 3 });
  }
});

test("balance tops up from other levels when one runs short", () => {
  const few = [...big.filter((q) => q.difficulty !== "hard"), { id: 100, similarGroup: null, difficulty: "hard" }];
  const ids = pickQuestions(few, 9, true, true);
  assert.equal(ids.length, 9);
  assert.equal(new Set(ids).size, 9);
  assert.ok(ids.includes(100));
});

// 8 lectures, 3-4 similar groups each, 3 questions per group (like the Automation bank)
import { lectureTargets, lectureOf } from "../lib/exam-pick";
const lect = Array.from({ length: 8 }, (_, l) => l + 1).flatMap((l) =>
  Array.from({ length: l % 2 ? 4 : 3 }, (_, g) => g).flatMap((g) =>
    [0, 1, 2].map((k) => ({ id: l * 100 + g * 10 + k, similarGroup: `L${l} · mövzu ${g}`, lecture: `Automation|${l}`, difficulty: levels[k] }))));
const lectureOfId = (id: number) => Math.floor(id / 100);

test("lectureTargets: equal shares, a short topic hands its share on", () => {
  assert.deepEqual(lectureTargets([4, 4, 4, 4], 8), [2, 2, 2, 2]);
  assert.deepEqual(lectureTargets([4, 3, 4], 10), [4, 3, 3]); // 10 → 3,3,3 + 1 to the biggest first
  assert.deepEqual(lectureTargets([1, 5, 5], 9), [1, 4, 4]);
  assert.deepEqual(lectureTargets([2, 2], 10), [2, 2]);
});

test("every student gets every lecture, the same number from each", () => {
  for (const count of [8, 10, 16, 20]) {
    const want = lectureTargets(Array.from({ length: 8 }, (_, l) => ((l + 1) % 2 ? 4 : 3)), count);
    for (let run = 0; run < 300; run++) {
      const ids = pickQuestions(lect, count, true);
      assert.equal(ids.length, count);
      const per = Array(8).fill(0);
      for (const id of ids) per[lectureOfId(id) - 1]++;
      assert.deepEqual(per, want, `count ${count}`);
      // still never two questions of one similar group
      assert.equal(new Set(ids.map((id) => Math.floor(id / 10))).size, ids.length);
    }
  }
});

test("lectures and difficulty balance together", () => {
  for (let run = 0; run < 200; run++) {
    const ids = pickQuestions(lect, 24, true, true);
    const per = Array(8).fill(0);
    for (const id of ids) per[lectureOfId(id) - 1]++;
    assert.deepEqual(per, [3, 3, 3, 3, 3, 3, 3, 3]);
  }
});

test("lectureOf reads the column or the L-prefix of the group", () => {
  assert.equal(lectureOf("4", undefined), 4);
  assert.equal(lectureOf("", "L7 · Massivlər"), 7);
  assert.equal(lectureOf(undefined, "Lambda"), null);
  assert.equal(lectureOf(undefined, ""), null);
});
