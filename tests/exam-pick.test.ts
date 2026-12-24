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
