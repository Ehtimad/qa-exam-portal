import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examRuns } from "@/lib/schema";
import { and, eq } from "drizzle-orm";
import { getManagedExam, loadItems, recomputeRun } from "@/lib/graded-db";
import { logActivity } from "@/lib/activity";
import { z } from "zod";

const schema = z.object({
  manual: z.record(z.string(), z.number().min(0).max(1000).nullable()).optional(),
  comment: z.string().max(5000).nullable().optional(),
});

async function getRunOf(examId: string, runId: string) {
  const [run] = await db.select().from(examRuns).where(and(eq(examRuns.id, runId), eq(examRuns.examId, examId))).limit(1);
  return run ?? null;
}

// Teacher sets/clears manual scores (any question) and a comment.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; runId: string }> }) {
  const session = await auth();
  const { id, runId } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) return NextResponse.json({ error: status === 404 ? "Tapılmadı" : "Forbidden" }, { status });
  const run = await getRunOf(id, runId);
  if (!run) return NextResponse.json({ error: "Cəhd tapılmadı" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Məlumat düzgün deyil" }, { status: 400 });

  const updates: Partial<typeof examRuns.$inferInsert> = {};
  if (parsed.data.manual) {
    const items = new Map((await loadItems(id)).map((i) => [i.id, i]));
    const manual: Record<string, number> = JSON.parse(run.manualScores);
    for (const [itemId, v] of Object.entries(parsed.data.manual)) {
      const it = items.get(itemId);
      if (!it) continue;
      if (v === null) delete manual[itemId];
      else if (v > it.points) return NextResponse.json({ error: `${it.key}: bal 0 ilə ${it.points} arasında olmalıdır` }, { status: 400 });
      else manual[itemId] = Math.round(v * 100) / 100;
    }
    updates.manualScores = JSON.stringify(manual);
  }
  if (parsed.data.comment !== undefined) updates.comment = parsed.data.comment;
  if (Object.keys(updates).length) await db.update(examRuns).set(updates).where(eq(examRuns.id, runId));
  const sc = await recomputeRun(runId, id);
  return NextResponse.json({ ok: true, total: sc?.total, max: sc?.max, needsReview: sc?.needsReview });
}

// Reset: delete the attempt so the student can start again from zero.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; runId: string }> }) {
  const session = await auth();
  const { id, runId } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) return NextResponse.json({ error: status === 404 ? "Tapılmadı" : "Forbidden" }, { status });
  const run = await getRunOf(id, runId);
  if (!run) return NextResponse.json({ error: "Cəhd tapılmadı" }, { status: 404 });
  await db.delete(examRuns).where(eq(examRuns.id, runId));
  await logActivity({ actorId: session!.user.id, actorEmail: session!.user.email, action: "exam.reset", targetType: "exam", targetId: id, details: { userId: run.userId } });
  return NextResponse.json({ ok: true });
}
