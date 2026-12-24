import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examRuns, users } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { getManagedExam, loadItems, loadSections, finalizeExpired } from "@/lib/graded-db";
import { scoreRun, levelOf, round2 } from "@/lib/graded";
import { mergeEvents } from "@/lib/graded-events";

const cell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s; // spreadsheet formula injection
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) return NextResponse.json({ error: status === 404 ? "Tapılmadı" : "Forbidden" }, { status });
  await finalizeExpired(id);
  const items = await loadItems(id);
  const sections = await loadSections(id);
  const rows = await db.select({ run: examRuns, email: users.email, name: users.name }).from(examRuns)
    .innerJoin(users, eq(examRuns.userId, users.id)).where(eq(examRuns.examId, id));

  const head = ["Ad", "Email", "Status", "Başladı", "Bitirdi", ...sections.map((s) => s.id), "Cəmi", "Maks", "Faiz", "Səviyyə", "Yoxlanmalı",
    "Tab/çıxış", "Kopya cəhdi", "Bloklanmış paste", "Screenshot", "Kod paste", ...items.map((i) => i.key), "Qeyd"];
  const lines = [head.map(cell).join(";")];
  for (const { run, email, name } of rows) {
    const sc = scoreRun(items, JSON.parse(run.answers), JSON.parse(run.manualScores));
    const pct = sc.max ? round2((sc.total / sc.max) * 100) : 0;
    const ev = mergeEvents(run.events, {});
    lines.push([name, email, run.status, run.startedAt.toISOString(), run.submittedAt?.toISOString() ?? "",
      ...sections.map((s) => sc.bySection[s.id]?.score ?? 0), sc.total, sc.max, pct, sc.needsReview ? "" : levelOf(pct).label, sc.needsReview,
      ev.focusLost ?? 0, ev.copyBlocked ?? 0, ev.pasteBlocked ?? 0, ev.printScreen ?? 0, ev.codePastes ?? 0,
      ...items.map((i) => sc.perItem[i.id]?.final ?? 0), run.comment ?? ""].map(cell).join(";"));
  }
  return new NextResponse("\uFEFF" + lines.join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="netice-${id.slice(0, 8)}.csv"` },
  });
}
