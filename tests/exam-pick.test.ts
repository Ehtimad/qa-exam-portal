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

import { calculateExamScore, cleanExamAnswers } from "../lib/scoring";
test("a repeated option never earns more than the question", () => {
  const qs = [{ id: 1, type: "multiple", points: 5, correctAnswers: [0, 2] }, { id: 2, type: "single", points: 5, correctAnswers: [1] }];
  const order = { "1": [0, 1, 2, 3], "2": [0, 1, 2, 3] };
  assert.equal(calculateExamScore({ "1": [0, 2], "2": [1] }, [1, 2], order, qs).score, 10);
  assert.equal(calculateExamScore({ "1": [0, 0, 0, 0, 0, 0], "2": [1, 1] }, [1, 2], order, qs).score, 2.5 + 5);
});
test("cleanExamAnswers keeps only real, unique picks of own questions", () => {
  const order = { "1": [0, 1, 2], "2": [0, 1, 2, 3] };
  const types = new Map([[1, "single"], [2, "multiple"]]);
  assert.deepEqual(cleanExamAnswers({ "1": [2, 0], "2": [1, 1, 9, -1, 3], "99": [0] }, [1, 2], order, types), { "1": [2], "2": [1, 3] });
});

import { similarPairs } from "../lib/answer-similarity";
test("similarPairs finds students with the same wrong choices", () => {
  const qs = [1, 2, 3, 4, 5].map((id) => ({ id, type: "single", points: 1, correctAnswers: [0], options: ["a", "b", "c", "d"] }));
  const order = [1, 2, 3, 4, 5];
  const id = (n: number[]) => Object.fromEntries(order.map((q) => [String(q), [0, 1, 2, 3]])) as Record<string, number[]>;
  const mk = (aid: string, uid: string, picks: number[]) => ({ id: aid, userId: uid, questionOrder: order, optionOrders: id([]),
    answers: Object.fromEntries(order.map((q, i) => [String(q), [picks[i]]])) });
  const pairs = similarPairs(qs, [
    mk("A", "u1", [2, 3, 1, 0, 2]),
    mk("B", "u2", [2, 3, 1, 0, 1]), // 3 identical wrong of 4 wrong
    mk("C", "u3", [1, 2, 3, 0, 0]), // different wrong ones
  ]);
  assert.equal(pairs.length, 1);
  assert.deepEqual([pairs[0].a, pairs[0].b, pairs[0].sameWrong], ["A", "B", 3]);
});

import { stuffingSuspect } from "../lib/graded";
test("stuffingSuspect flags a bare keyword list, not an explanation", () => {
  const rubric = { criteria: [
    { label: "a", weight: 1, keywords: [["encapsulation"]] },
    { label: "b", weight: 1, keywords: [["private"]] },
    { label: "c", weight: 1, keywords: [["getter", "setter"]] },
  ] };
  assert.ok(stuffingSuspect("encapsulation private getter setter", rubric));
  assert.ok(stuffingSuspect("encapsulation\nprivate\ngetter", rubric));
  assert.equal(stuffingSuspect("Encapsulation sahələri private edib onlara yalnız getter və setter metodları ilə çatmağa icazə verməkdir, beləliklə obyektin vəziyyəti qorunur.", rubric), null);
});
