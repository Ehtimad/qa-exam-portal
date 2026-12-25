import { test } from "node:test";
import assert from "node:assert/strict";
import { deadlineFor, secondsLeft } from "../lib/exam-deadline";

const now = new Date("2026-12-25T10:00:00Z");

test("deadline: start + time limit", () => {
  assert.equal(deadlineFor({ timeLimitMinutes: 30, endsAt: null }, 0, now)?.toISOString(), "2026-12-25T10:30:00.000Z");
});

test("deadline: an older session keeps only the time it had left", () => {
  assert.equal(deadlineFor({ timeLimitMinutes: 30, endsAt: null }, 20 * 60, now)?.toISOString(), "2026-12-25T10:10:00.000Z");
  assert.equal(deadlineFor({ timeLimitMinutes: 30, endsAt: null }, 99 * 60, now)?.toISOString(), now.toISOString());
});

test("deadline: never past the exam's end", () => {
  const endsAt = new Date("2026-12-25T10:15:00Z");
  assert.equal(deadlineFor({ timeLimitMinutes: 30, endsAt }, 0, now)?.toISOString(), endsAt.toISOString());
  assert.equal(deadlineFor({ timeLimitMinutes: null, endsAt }, 0, now)?.toISOString(), endsAt.toISOString());
  assert.equal(deadlineFor({ timeLimitMinutes: 10, endsAt }, 0, now)?.toISOString(), "2026-12-25T10:10:00.000Z");
});

test("deadline: none without a limit or an end", () => {
  assert.equal(deadlineFor({ timeLimitMinutes: null, endsAt: null }, 0, now), null);
  assert.equal(deadlineFor(null, 0, now), null);
});

test("secondsLeft counts down and stops at 0", () => {
  assert.equal(secondsLeft(new Date("2026-12-25T10:01:30Z"), now), 90);
  assert.equal(secondsLeft(new Date("2026-12-25T09:59:00Z"), now), 0);
  assert.equal(secondsLeft(null, now), null);
});
