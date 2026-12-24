import { test } from "node:test";
import assert from "node:assert/strict";
import { questionStats } from "../lib/question-stats";

const q = { id: 1, type: "single", points: 1, correctAnswers: [0], options: ["A", "B", "C"] };
// option order shuffled: display 0 = original 2, display 1 = original 0, display 2 = original 1
const order = { "1": [2, 0, 1] };
const att = (display: number[] | null) => ({ answers: (display ? { "1": display } : {}) as Record<string, number[]>, questionOrder: [1], optionOrders: order });

test("counts correct, wrong and unanswered in original option space", () => {
  const [s] = questionStats([q], [att([1]), att([0]), att([0]), att([0]), att(null), att([2])]);
  assert.equal(s.seen, 6);
  assert.equal(s.correct, 1);     // display 1 → original 0
  assert.equal(s.wrong, 4);
  assert.equal(s.unanswered, 1);
  assert.deepEqual(s.picks, [1, 1, 3]); // original C chosen 3 times
  assert.equal(s.wrongPct, 83);
});

test("a wrong option picked more than the right one is the trap", () => {
  const [s] = questionStats([q], [att([1]), att([0]), att([0]), att([0]), att(null), att([2])]);
  assert.deepEqual(s.trap, { option: 2, picks: 3 });
  assert.ok(s.flags.includes("hard"));
  assert.ok(s.flags.includes("trap"));
});

test("too few answers raise no flags", () => {
  const [s] = questionStats([q], [att([0]), att([0])]);
  assert.deepEqual(s.flags, []);
});
