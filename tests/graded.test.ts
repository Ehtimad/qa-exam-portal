import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { itemsFromSeed, rubricScore, choiceScore, scoreRun, safeHtml, cleanAnswers, levelOf, normalize, type GradedItem } from "../lib/graded";

const seed = JSON.parse(readFileSync(new URL("../exam-data/java-oop-final.json", import.meta.url), "utf8"));
const { items: raw, errors, warnings } = itemsFromSeed(seed);
const items = raw.map((r, i) => ({ ...r, id: "id" + i })) as GradedItem[];
const by = (k: string) => items.find((i) => i.key === k)!;

test("seed imports cleanly: 31 items, 100 points, no errors", () => {
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(items.length, 31);
  assert.equal(items.reduce((t, i) => t + i.points, 0), 100);
});

test("model answers get full points", () => {
  for (const k of ["E1", "E2"]) {
    const it = by(k);
    const r = rubricScore(seed.model[k], it.rubric, it.points);
    assert.equal(r.score, it.points, k + " missed: " + r.results.filter((x) => !x.matched).map((x) => x.label).join(", "));
  }
});

test("good theory answers score high, partial answers partial, junk zero", () => {
  const d4 = by("D4");
  const good = "throw metodun içində new Exception ilə exception obyekti atır. throws isə metod başlığında elan edir ki, metod exception ata bilər. finally xəta olsa da olmasa da həmişə işləyir. Məsələn testdə driver.quit() ilə brauzeri bağlamaq.";
  assert.equal(rubricScore(good, d4.rubric, 4).score, 4);
  const partial = "throws metod imzasında yazılır. finally həmişə işləyir.";
  const p = rubricScore(partial, d4.rubric, 4).score;
  assert.ok(p > 0 && p < 4, "partial=" + p);
  assert.equal(rubricScore("bilmirəm", d4.rubric, 4).score, 0);
  assert.equal(rubricScore("", d4.rubric, 4).score, 0);
});

test("weak Wallet code gets partial credit, not 0", () => {
  const e1 = by("E1");
  const weak = "public class Wallet {\n private String walletId;\n private double balance;\n private double dailyLimit;\n public double getBalance(){ return balance; }\n}";
  const s = rubricScore(weak, e1.rubric, 12).score;
  assert.ok(s >= 2 && s <= 5, "weak=" + s);
});

test("Azerbaijani letters and case are ignored", () => {
  assert.equal(normalize("Məbləğ MÜSBƏT olmalıdır"), "mebleg musbet olmalidir");
});

test("multiple choice partial scoring", () => {
  assert.equal(choiceScore("multiple", ["a", "c", "e", "f"], ["a", "c", "e", "f"], 3), 3);
  assert.equal(choiceScore("multiple", ["a", "c", "e"], ["a", "c", "e", "f"], 3), 2.25);
  assert.equal(choiceScore("multiple", ["a", "b", "c", "d", "e", "f"], ["a", "c", "e", "f"], 3), 1.5);
  assert.equal(choiceScore("multiple", ["b", "d"], ["a", "c", "e", "f"], 3), 0);
  assert.equal(choiceScore("single", "b", ["b"], 2), 2);
  assert.equal(choiceScore("single", ["b", "c"], ["b"], 2), 0);
});

test("manual score overrides auto and is clamped", () => {
  const d1 = by("D1");
  const r = scoreRun([d1], { [d1.id]: "bir şey" }, { [d1.id]: 9 });
  assert.equal(r.total, 4);
  const r2 = scoreRun([d1], { [d1.id]: "bir şey" }, {});
  assert.equal(r2.needsReview, 1);
});

test("safeHtml keeps allowed tags only and strips attributes/scripts", () => {
  assert.equal(safeHtml("<b>x</b><script>alert(1)</script>"), "<b>x</b>&lt;script&gt;alert(1)&lt;/script&gt;");
  assert.equal(safeHtml('<b onclick="x">y</b>'), '&lt;b onclick=&quot;x&quot;&gt;y</b>');
  assert.equal(safeHtml("<code>a < b</code>"), "<code>a &lt; b</code>");
});

test("cleanAnswers drops unknown items and invalid options", () => {
  const a1 = by("A1"), b1 = by("B1"), d1 = by("D1");
  const out = cleanAnswers(items, { [a1.id]: "zz", [b1.id]: ["a", "zz", "a"], [d1.id]: "  ", nope: "x" });
  assert.deepEqual(out, { [b1.id]: ["a"] });
});

test("levels", () => {
  assert.equal(levelOf(90).label, "Strong Junior");
  assert.equal(levelOf(70).label, "Junior");
  assert.equal(levelOf(50).label, "Intern");
  assert.equal(levelOf(49.9).label, "Hazır deyil");
});
