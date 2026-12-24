import { newPdf, SANS, SERIF, C, fill, stroke, color, num, type RGB } from "./doc";
import { fmtDateLong } from "../format";
import type { jsPDF } from "jspdf";

export interface CertificateData {
  id: string;
  studentName: string;
  examTitle: string;
  groupName: string | null;
  completedAt: Date;
  score: number; maxScore: number;
  siteUrl: string;
}

/** Centred letter-spaced text: jsPDF's own centring ignores charSpace. */
function spaced(doc: jsPDF, text: string, cx: number, y: number, cs: number) {
  const w = doc.getTextWidth(text) + cs * (text.length - 1);
  doc.text(text, cx - w / 2, y, { charSpace: cs });
}

const CREAM: RGB = [253, 251, 245];
const GOLD_LIGHT: RGB = [222, 197, 140];

/** Landscape A4 certificate: cream paper, navy and gold frame, serif name, seal. */
export function drawCertificatePdf(d: CertificateData): jsPDF {
  const doc = newPdf("landscape");
  const W = 297, H = 210, cx = W / 2;
  const pct = Math.round((d.score / d.maxScore) * 100);

  // paper and frame
  fill(doc, CREAM); doc.rect(0, 0, W, H, "F");
  fill(doc, C.navy); doc.rect(0, 0, W, 7, "F"); doc.rect(0, H - 7, W, 7, "F");
  stroke(doc, C.gold); doc.setLineWidth(0.8); doc.rect(12, 14, W - 24, H - 28);
  stroke(doc, GOLD_LIGHT); doc.setLineWidth(0.3); doc.rect(14.5, 16.5, W - 29, H - 33);
  // corner ornaments
  fill(doc, C.gold);
  for (const [x, y] of [[12, 14], [W - 12, 14], [12, H - 14], [W - 12, H - 14]] as const) {
    doc.circle(x, y, 1.6, "F");
  }

  // brand line
  color(doc, C.gold); doc.setFont(SANS, "semibold"); doc.setFontSize(9);
  spaced(doc, "QA EXAM PORTAL", cx, 32, 1.6);

  // title
  color(doc, C.navy); doc.setFont(SERIF, "bold"); doc.setFontSize(34);
  spaced(doc, "SERTİFİKAT", cx, 50, 2.5);
  color(doc, C.muted); doc.setFont(SANS, "normal"); doc.setFontSize(11);
  spaced(doc, "UĞURLU NƏTİCƏ HAQQINDA", cx, 58, 1.2);

  // divider with diamond
  stroke(doc, C.gold); doc.setLineWidth(0.4);
  doc.line(cx - 45, 65, cx - 4, 65); doc.line(cx + 4, 65, cx + 45, 65);
  fill(doc, C.gold);
  doc.triangle(cx - 2.5, 65, cx, 62.5, cx + 2.5, 65, "F"); doc.triangle(cx - 2.5, 65, cx, 67.5, cx + 2.5, 65, "F");

  // recipient
  color(doc, C.text); doc.setFont(SANS, "normal"); doc.setFontSize(12);
  doc.text("Bu sertifikat təsdiq edir ki,", cx, 79, { align: "center" });
  let nameSize = 32;
  doc.setFont(SERIF, "bold");
  doc.setFontSize(nameSize);
  while (doc.getTextWidth(d.studentName) > W - 90 && nameSize > 18) { nameSize -= 1; doc.setFontSize(nameSize); }
  color(doc, C.ink);
  doc.text(d.studentName, cx, 96, { align: "center" });
  const nw = Math.max(90, doc.getTextWidth(d.studentName) + 16);
  stroke(doc, C.gold); doc.setLineWidth(0.5); doc.line(cx - nw / 2, 100, cx + nw / 2, 100);

  color(doc, C.text); doc.setFont(SANS, "normal"); doc.setFontSize(12);
  const lines: string[] = doc.splitTextToSize(`«${d.examTitle}» imtahanını uğurla başa vurmuşdur.`, W - 100);
  doc.text(lines, cx, 110, { align: "center" });

  // three facts
  const fy = 132;
  const facts: [string, string][] = [
    ["NƏTİCƏ", `${pct}%`],
    ["BAL", `${num(d.score)} / ${num(d.maxScore)}`],
    ["TARİX", fmtDateLong(d.completedAt)],
  ];
  if (d.groupName) facts.push(["QRUP", d.groupName]);
  const colW = 52, total = colW * facts.length, x0 = cx - total / 2;
  facts.forEach(([label, value], i) => {
    const x = x0 + i * colW + colW / 2;
    if (i > 0) { stroke(doc, GOLD_LIGHT); doc.setLineWidth(0.3); doc.line(x0 + i * colW, fy - 6, x0 + i * colW, fy + 6); }
    color(doc, C.muted); doc.setFont(SANS, "semibold"); doc.setFontSize(8);
    spaced(doc, label, x, fy - 2, 0.8);
    color(doc, i === 0 ? C.green : C.ink); doc.setFont(SANS, "bold"); doc.setFontSize(i === 0 ? 15 : 12);
    doc.text(value, x, fy + 5, { align: "center" });
  });

  // seal (right) and signature line (left)
  const sx = W - 62, sy = 166;
  fill(doc, C.navy); doc.circle(sx, sy, 14, "F");
  stroke(doc, C.gold); doc.setLineWidth(0.7); doc.circle(sx, sy, 12, "S");
  doc.setLineWidth(0.25); doc.circle(sx, sy, 10.6, "S");
  color(doc, GOLD_LIGHT); doc.setFont(SANS, "bold"); doc.setFontSize(6.5);
  spaced(doc, "QA EXAM", sx, sy - 2.5, 0.6);
  spaced(doc, "PORTAL", sx, sy + 1.2, 0.6);
  doc.setFontSize(9); color(doc, [255, 255, 255]);
  doc.text(`${pct}%`, sx, sy + 6.6, { align: "center" });

  stroke(doc, C.muted); doc.setLineWidth(0.3); doc.line(48, 170, 108, 170);
  color(doc, C.muted); doc.setFont(SANS, "normal"); doc.setFontSize(9);
  doc.text("QA Exam Portal", 78, 175, { align: "center" });

  // verification
  color(doc, C.faint); doc.setFontSize(7.5);
  doc.text(`Sertifikat ID: ${d.id}`, cx, H - 24, { align: "center" });
  color(doc, C.blue);
  const url = `${d.siteUrl}/verify/${d.id}`;
  doc.textWithLink(`Yoxlama: ${url}`, cx - doc.getTextWidth(`Yoxlama: ${url}`) / 2, H - 19.5, { url });

  return doc;
}
