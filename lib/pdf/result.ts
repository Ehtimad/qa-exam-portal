import { newPdf, SANS, C, fill, stroke, color, num, type RGB } from "./doc";
import { fmtDateTime, fmtDuration } from "../format";
import type { jsPDF } from "jspdf";


export interface ResultPdfData {
  id: string;
  title: string;
  studentName: string | null;
  groupName: string | null;
  completedAt: Date;
  score: number; maxScore: number;
  correctAnswers: number; totalQuestions: number;
  duration: number | null;
  viewer: "student" | "staff";
  passPct: number;
  questions: {
    text: string; options: string[]; correctAnswers: number[]; explanation: string | null;
    given: number[]; earned: number; points: number; status: "correct" | "partial" | "wrong" | "unanswered";
  }[];
}

/** A4 result sheet: header, summary cards, pass bar, one block per question. */
export function drawResultPdf(d: ResultPdfData): jsPDF {
  const attempt = d;
  const { studentName, groupName, viewer, title } = d;
  const pct = Math.round((d.score / d.maxScore) * 100);
  const PASS_PCT = d.passPct;
  const passed = pct >= PASS_PCT;
  const scored = d.questions.map((x) => ({ q: x, given: x.given, earned: x.earned, points: x.points, status: x.status }));
  const doc = newPdf("portrait");
  const W = 210, H = 297, M = 16, CW = W - 2 * M;
  const BOTTOM = H - 18;

  // ── header band ──────────────────────────────────────────────
  fill(doc, C.navy); doc.rect(0, 0, W, 38, "F");
  fill(doc, C.blue); doc.rect(0, 38, W, 1.6, "F");
  color(doc, [165, 180, 252]); doc.setFont(SANS, "semibold"); doc.setFontSize(8.5);
  doc.text("QA EXAM PORTAL  ·  İMTAHAN NƏTİCƏSİ", M, 12, { charSpace: 0.4 });
  color(doc, [255, 255, 255]); doc.setFont(SANS, "bold"); doc.setFontSize(19);
  doc.text(doc.splitTextToSize(title, CW - 40)[0], M, 23);
  doc.setFont(SANS, "normal"); doc.setFontSize(10); color(doc, [203, 213, 225]);
  doc.text(fmtDateTime(attempt.completedAt), M, 31);

  // status pill, top right
  const pill = passed ? "KEÇDİ" : "KƏSİLDİ";
  doc.setFont(SANS, "bold"); doc.setFontSize(10);
  const pw = doc.getTextWidth(pill) + 10;
  fill(doc, passed ? C.green : C.red);
  doc.roundedRect(W - M - pw, 17, pw, 8, 4, 4, "F");
  color(doc, [255, 255, 255]); doc.text(pill, W - M - pw / 2, 22.6, { align: "center" });

  // ── student ─────────────────────────────────────────────────
  let y = 52;
  color(doc, C.muted); doc.setFont(SANS, "semibold"); doc.setFontSize(8);
  doc.text("TƏLƏBƏ", M, y, { charSpace: 0.3 });
  color(doc, C.ink); doc.setFont(SANS, "bold"); doc.setFontSize(16);
  doc.text(studentName ?? "–", M, y + 7);
  if (groupName) {
    doc.setFont(SANS, "normal"); doc.setFontSize(10); color(doc, C.muted);
    doc.text(`Qrup: ${groupName}`, W - M, y + 7, { align: "right" });
  }

  // ── stat cards ──────────────────────────────────────────────
  y += 14;
  const tone: RGB = passed ? C.green : pct >= 50 ? C.amber : C.red;
  const stats: [string, string, RGB][] = [
    ["Bal", `${num(attempt.score)} / ${num(attempt.maxScore)}`, tone],
    ["Faiz", `${pct}%`, tone],
    ["Düzgün cavab", `${attempt.correctAnswers} / ${attempt.totalQuestions}`, C.ink],
    ["Müddət", fmtDuration(attempt.duration), C.ink],
  ];
  const gap = 4, cw = (CW - gap * 3) / 4;
  stats.forEach(([label, value, c], i) => {
    const x = M + i * (cw + gap);
    fill(doc, C.bg); stroke(doc, C.line); doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cw, 22, 2.5, 2.5, "FD");
    color(doc, C.muted); doc.setFont(SANS, "normal"); doc.setFontSize(8.5);
    doc.text(label, x + 4, y + 7);
    color(doc, c); doc.setFont(SANS, "bold"); doc.setFontSize(15);
    doc.text(value, x + 4, y + 16.5);
  });

  // ── progress bar with the pass mark ─────────────────────────
  y += 30;
  fill(doc, C.line); doc.roundedRect(M, y, CW, 3, 1.5, 1.5, "F");
  if (pct > 0) { fill(doc, tone); doc.roundedRect(M, y, Math.max(3, (CW * Math.min(pct, 100)) / 100), 3, 1.5, 1.5, "F"); }
  const px = M + (CW * PASS_PCT) / 100;
  stroke(doc, C.ink); doc.setLineWidth(0.4); doc.line(px, y - 1.5, px, y + 4.5);
  color(doc, C.muted); doc.setFont(SANS, "normal"); doc.setFontSize(7.5);
  doc.text(`Keçid həddi ${PASS_PCT}%`, px, y + 8.5, { align: "center" });

  // ── questions ───────────────────────────────────────────────
  y += 18;
  if (scored.length > 0) {
    color(doc, C.ink); doc.setFont(SANS, "bold"); doc.setFontSize(12);
    doc.text("Suallar üzrə nəticə", M, y);
    const counts = { correct: 0, partial: 0, wrong: 0, unanswered: 0 };
    scored.forEach((r) => counts[r.status]++);
    doc.setFont(SANS, "normal"); doc.setFontSize(9); color(doc, C.muted);
    doc.text(`${counts.correct} düzgün · ${counts.partial} qismən · ${counts.wrong} səhv · ${counts.unanswered} cavablandırılmayıb`, W - M, y, { align: "right" });
    y += 5;
  }

  const IX = M + 12, IW = CW - 16; // inner text column of a question block
  scored.forEach(({ q, given, earned, points, status }, idx) => {
    const c: RGB = status === "correct" ? C.green : status === "partial" ? C.amber : status === "unanswered" ? C.faint : C.red;
    const bg: RGB = status === "correct" ? C.greenBg : status === "partial" ? C.amberBg : status === "unanswered" ? C.bg : C.redBg;
    const pick = given.map((i) => q.options[i] ?? "–").join("; ") || "Cavablandırılmayıb";
    const right = q.correctAnswers.map((i) => q.options[i] ?? "–").join("; ");
    const showExpl = !!q.explanation && (viewer === "staff" || status !== "correct");

    doc.setFont(SANS, "semibold"); doc.setFontSize(10);
    const qLines: string[] = doc.splitTextToSize(q.text, IW - 24);
    doc.setFont(SANS, "normal"); doc.setFontSize(9);
    const pLines: string[] = doc.splitTextToSize(pick, IW - 28);
    const rLines: string[] = status === "correct" ? [] : doc.splitTextToSize(right, IW - 28);
    const eLines: string[] = showExpl ? doc.splitTextToSize(q.explanation!, IW - 6) : [];
    const LH = 4.4;
    const h = 6 + qLines.length * 4.8 + 2 + pLines.length * LH + (rLines.length ? 1.5 + rLines.length * LH : 0)
      + (eLines.length ? 3 + 3.5 + eLines.length * 4 + 2 : 0) + 4;

    if (y + h > BOTTOM) { doc.addPage(); y = 18; }

    // block
    stroke(doc, C.line); doc.setLineWidth(0.3); fill(doc, [255, 255, 255]);
    doc.roundedRect(M, y, CW, h, 2, 2, "FD");
    fill(doc, c); doc.rect(M, y, 1.4, h, "F");
    // number
    color(doc, C.faint); doc.setFont(SANS, "bold"); doc.setFontSize(10);
    doc.text(`${idx + 1}.`, M + 5, y + 6.5);
    // points chip
    const chip = `${earned > 0 ? "+" : ""}${num(earned)} / ${num(points)}`;
    doc.setFontSize(8.5);
    const chw = doc.getTextWidth(chip) + 6;
    fill(doc, bg); doc.roundedRect(W - M - 4 - chw, y + 2.8, chw, 5.6, 2.8, 2.8, "F");
    color(doc, c); doc.text(chip, W - M - 4 - chw / 2, y + 6.7, { align: "center" });

    let ty = y + 6.5;
    color(doc, C.ink); doc.setFont(SANS, "semibold"); doc.setFontSize(10);
    doc.text(qLines, IX, ty); ty += qLines.length * 4.8 + 2;

    doc.setFontSize(9);
    color(doc, C.muted); doc.setFont(SANS, "normal");
    doc.text(viewer === "student" ? "Sizin cavab" : "Tələbənin cavabı", IX, ty);
    color(doc, c); doc.setFont(SANS, "semibold");
    doc.text(pLines, IX + 28, ty); ty += pLines.length * LH;
    if (rLines.length) {
      ty += 1.5;
      color(doc, C.muted); doc.setFont(SANS, "normal"); doc.text("Düzgün cavab", IX, ty);
      color(doc, C.green); doc.setFont(SANS, "semibold"); doc.text(rLines, IX + 28, ty);
      ty += rLines.length * LH;
    }
    if (eLines.length) {
      ty += 1;
      const eh = 3.5 + eLines.length * 4 + 2.5;
      fill(doc, C.bg); doc.roundedRect(IX - 2, ty - 1, IW, eh, 1.5, 1.5, "F");
      color(doc, C.muted); doc.setFont(SANS, "semibold"); doc.setFontSize(7.5);
      doc.text("İZAHAT", IX + 1, ty + 2.6, { charSpace: 0.3 });
      color(doc, C.text); doc.setFont(SANS, "normal"); doc.setFontSize(8.8);
      doc.text(eLines, IX + 1, ty + 6.6);
    }
    y += h + 3;
  });

  // ── footer on every page ────────────────────────────────────
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    stroke(doc, C.line); doc.setLineWidth(0.3); doc.line(M, H - 12, W - M, H - 12);
    color(doc, C.faint); doc.setFont(SANS, "normal"); doc.setFontSize(7.5);
    doc.text(`QA Exam Portal  ·  Nəticə ID: ${attempt.id}`, M, H - 7.5);
    doc.text(`Səhifə ${p} / ${pages}`, W - M, H - 7.5, { align: "right" });
  }

  return doc;
}
