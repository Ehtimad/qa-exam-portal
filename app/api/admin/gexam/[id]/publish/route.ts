import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examRuns, users } from "@/lib/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getManagedExam, loadItems, loadSections, finalizeExpired } from "@/lib/graded-db";
import { scoreRun, levelOf, round2 } from "@/lib/graded";
import { mailConfigured, resultEmail, sendMail } from "@/lib/mailer";
import { logActivity } from "@/lib/activity";
import { z } from "zod";

const schema = z.object({ runIds: z.array(z.string()).min(1).max(500), email: z.boolean() });

// Only the teacher triggers this. Nothing is sent automatically.
// email=false → show the result in the student's portal only; email=true → also send it by email.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) return NextResponse.json({ error: status === 404 ? "Tapılmadı" : "Forbidden" }, { status });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Məlumat düzgün deyil" }, { status: 400 });
  if (parsed.data.email && !mailConfigured()) {
    return NextResponse.json({ error: "Email qurulmayıb: Vercel-də SMTP_HOST, SMTP_USER, SMTP_PASS dəyişənlərini əlavə edin" }, { status: 412 });
  }

  await finalizeExpired(id);
  const items = await loadItems(id);
  const sections = await loadSections(id);
  const runs = await db.select({ run: examRuns, email: users.email, name: users.name }).from(examRuns)
    .innerJoin(users, eq(examRuns.userId, users.id))
    .where(and(eq(examRuns.examId, id), inArray(examRuns.id, parsed.data.runIds)));

  const base = process.env.AUTH_URL || process.env.NEXTAUTH_URL || req.nextUrl.origin;
  const results: { email: string; ok: boolean; error?: string }[] = [];
  for (const { run, email, name } of runs) {
    if (run.status === "in_progress") { results.push({ email, ok: false, error: "imtahan hələ davam edir" }); continue; }
    const sc = scoreRun(items, JSON.parse(run.answers), JSON.parse(run.manualScores));
    if (sc.needsReview > 0) { results.push({ email, ok: false, error: `${sc.needsReview} açıq cavab yoxlanmayıb` }); continue; }
    const pct = sc.max ? round2((sc.total / sc.max) * 100) : 0;
    const now = new Date();
    if (parsed.data.email) {
      const msg = resultEmail({
        name: name ?? email, examTitle: exam.title, score: sc.total, max: sc.max, pct, level: levelOf(pct).label,
        sections: sections.map((s) => ({ title: s.title, score: sc.bySection[s.id]?.score ?? 0, max: sc.bySection[s.id]?.max ?? 0 })),
        comment: run.comment, url: `${base}/exams/${id}`,
      });
      try { await sendMail(email, msg.subject, msg.html, msg.text); }
      catch (e) { results.push({ email, ok: false, error: (e as Error).message }); continue; }
    }
    await db.update(examRuns).set({ totalScore: sc.total, maxScore: sc.max, publishedAt: run.publishedAt ?? now, ...(parsed.data.email ? { emailedAt: now } : {}) })
      .where(eq(examRuns.id, run.id));
    results.push({ email, ok: true });
  }
  await logActivity({ actorId: session!.user.id, actorEmail: session!.user.email, action: parsed.data.email ? "exam.email" : "exam.publish", targetType: "exam", targetId: id, details: { ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length } });
  return NextResponse.json({ results });
}
