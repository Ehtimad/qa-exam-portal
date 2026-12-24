import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { loadAttemptQuestions, scoreRows } from "@/lib/attempt-view";
import { getAttemptForPdf } from "@/lib/attempt-access";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const found = await getAttemptForPdf(id, session);
  if (!found) return NextResponse.json({ error: "Tapılmadı" }, { status: 404 });
  const { attempt, studentName } = found;

  const questionOrder: number[] = attempt.questionOrder ? JSON.parse(attempt.questionOrder) : [];
  const { rows: qRows, optionOrders } = await loadAttemptQuestions(attempt);
  const scored = scoreRows(qRows, optionOrders, JSON.parse(attempt.answers), attempt.maxScore);
  const pct = Math.round((attempt.score / attempt.maxScore) * 100);
  const passed = pct >= 70;
  const dur = attempt.duration ? `${Math.floor(attempt.duration / 60)} dəq ${attempt.duration % 60} san` : "–";

  const doc = new jsPDF({ unit: "mm", format: "a4" });

  // Header
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("QA İmtahan Nəticəsi", 105, 12, { align: "center" });
  doc.setFontSize(10);
  doc.text(`${new Date(attempt.completedAt).toLocaleString("az-AZ")}`, 105, 22, { align: "center" });

  // Summary box
  doc.setTextColor(0);
  doc.setFontSize(12);
  let y = 36;

  const summaryData = [
    ["Ad Soyad:", studentName ?? "–"],
    ["Bal:", `${attempt.score} / ${attempt.maxScore}`],
    ["Faiz:", `${pct}%`],
    ["Düzgün cavablar:", `${attempt.correctAnswers} / ${attempt.totalQuestions}`],
    ["Müddət:", dur],
    ["Nəticə:", passed ? "KEÇDİ ✓" : "KƏSİLDİ ✗"],
  ];

  for (const [label, val] of summaryData) {
    doc.setFont("helvetica", "bold");
    doc.text(label, 14, y);
    doc.setFont("helvetica", "normal");
    if (label === "Nəticə:") {
      doc.setTextColor(passed ? 22 : 220, passed ? 163 : 38, passed ? 74 : 38);
    }
    doc.text(val, 60, y);
    doc.setTextColor(0);
    y += 7;
  }

  // Question breakdown
  if (questionOrder.length > 0) {
    y += 4;
    const rows: (string | number)[][] = [];
    let displayIdx = 1;
    for (const { q, given, earned, status } of scored) {
      rows.push([
        displayIdx++,
        q.text.length > 60 ? q.text.slice(0, 57) + "..." : q.text,
        given.map((i) => q.options[i] ?? "–").join(", ") || "Cavab yoxdur",
        q.correctAnswers.map((i) => q.options[i] ?? "–").join(", "),
        earned > 0 ? `+${earned}` : "0",
        status === "correct" ? "✓" : status === "partial" ? "~" : "✗",
      ]);
    }

    autoTable(doc, {
      startY: y,
      head: [["#", "Sual", "Seçdiyiniz", "Düzgün cavab", "Bal", ""]],
      body: rows,
      styles: { fontSize: 7, cellPadding: 1.5, overflow: "linebreak" },
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 65 },
        2: { cellWidth: 45 },
        3: { cellWidth: 45 },
        4: { cellWidth: 12 },
        5: { cellWidth: 10 },
      },
    });
  }

  const pdfBytes = doc.output("arraybuffer");
  return new NextResponse(Buffer.from(pdfBytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="netice-${attempt.id}.pdf"`,
    },
  });
}
