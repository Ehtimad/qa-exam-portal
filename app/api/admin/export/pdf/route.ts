import { NextResponse } from "next/server";
import { passPctLookupAll } from "@/lib/pass";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAttempts, exams, users } from "@/lib/schema";
import { eq, sql } from "drizzle-orm";
import { newPdf, SANS } from "@/lib/pdf/doc";
import { fmtDateTime } from "@/lib/format";
import autoTable from "jspdf-autotable";
import { canExportResults } from "@/lib/rbac";

export async function GET() {
  const session = await auth();
  if (!session || !canExportResults(session.user.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results = await db
    .select({
      score: examAttempts.score,
      examId: examAttempts.examId,
      maxScore: examAttempts.maxScore,
      correctAnswers: examAttempts.correctAnswers,
      totalQuestions: examAttempts.totalQuestions,
      duration: examAttempts.duration,
      completedAt: examAttempts.completedAt,
      userName: users.name,
      userEmail: users.email,
      userGroup: users.groupName,
      examTitle: exams.title,
    })
    .from(examAttempts)
    .leftJoin(users, eq(examAttempts.userId, users.id))
    .leftJoin(exams, eq(examAttempts.examId, exams.id))
    .orderBy(sql`${examAttempts.completedAt} DESC`);

  const passOf = await passPctLookupAll();
  const doc = newPdf("landscape");

  doc.setFont(SANS, "bold");
  doc.setFontSize(16);
  doc.text("İmtahan Nəticələri", 14, 16);
  doc.setFont(SANS, "normal");
  doc.setFontSize(10);
  doc.text(`Hazırlanma tarixi: ${fmtDateTime(new Date())}`, 14, 23);

  const rows = results.map((r, i) => {
    const pct = Math.round((r.score / r.maxScore) * 100);
    const dur = r.duration ? `${Math.floor(r.duration / 60)} dəq ${r.duration % 60} san` : "–";
    return [
      i + 1,
      r.userName ?? "–",
      r.userEmail ?? "–",
      r.examTitle ?? "–",
      r.userGroup ?? "–",
      `${r.score}/${r.maxScore}`,
      `${pct}%`,
      `${r.correctAnswers}/${r.totalQuestions}`,
      dur,
      pct >= passOf(r.examId) ? "Keçdi" : "Kəsildi",
      fmtDateTime(r.completedAt),
    ];
  });

  autoTable(doc, {
    startY: 28,
    head: [["#", "Ad Soyad", "E-poçt", "İmtahan", "Qrup", "Bal", "Faiz", "Düzgün", "Müddət", "Nəticə", "Tarix"]],
    body: rows,
    styles: { font: SANS, fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [23, 37, 84], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 34 },
      2: { cellWidth: 44 },
      3: { cellWidth: 34 },
      4: { cellWidth: 22 },
      5: { cellWidth: 20 },
      6: { cellWidth: 13 },
      7: { cellWidth: 15 },
      8: { cellWidth: 20 },
      9: { cellWidth: 16 },
      10: { cellWidth: 28 },
    },
    didParseCell: (data) => {
      if (data.column.index === 9 && data.section === "body") {
        data.cell.styles.textColor = String(data.cell.raw) === "Keçdi" ? [22, 163, 74] : [220, 38, 38];
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  const passCount = results.filter((r) => (r.score / r.maxScore) * 100 >= passOf(r.examId)).length;
  const avg = results.length > 0
    ? Math.round(results.reduce((s, r) => s + (r.score / r.maxScore) * 100, 0) / results.length)
    : 0;

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? 200;
  doc.setFontSize(10);
  doc.setTextColor(0);
  doc.text(
    `Cəmi: ${results.length} nəticə  |  Keçən: ${passCount}  |  Kəsilən: ${results.length - passCount}  |  Orta: ${avg}%`,
    14,
    finalY + 8
  );

  const pdfBytes = doc.output("arraybuffer");

  return new NextResponse(Buffer.from(pdfBytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="neticeler-${Date.now()}.pdf"`,
    },
  });
}
