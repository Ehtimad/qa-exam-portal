import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examRuns } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { finalizeRun, getRun, loadItems, SAVE_GRACE_MS } from "@/lib/graded-db";
import { cleanAnswers } from "@/lib/graded";
import { mergeEvents } from "@/lib/graded-events";
import { logActivity } from "@/lib/activity";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const run = await getRun(id, session.user.id);
  if (!run) return NextResponse.json({ error: "Aktiv imtahan tapılmadı" }, { status: 404 });
  if (run.status !== "in_progress") return NextResponse.json({ ok: true, already: true });

  const items = await loadItems(id);
  const now = new Date();
  const late = now.getTime() > run.deadlineAt.getTime() + SAVE_GRACE_MS;
  const body = await req.json().catch(() => ({}));
  // After the deadline only the answers already saved in time count.
  const updates: Partial<typeof examRuns.$inferInsert> = { events: JSON.stringify(mergeEvents(run.events, body?.events)) };
  if (!late) { updates.answers = JSON.stringify(cleanAnswers(items, body?.answers ?? {})); updates.lastSavedAt = now; }
  await db.update(examRuns).set(updates).where(eq(examRuns.id, run.id));
  await finalizeRun(run.id, items, late ? "timeout" : "submitted", late ? run.deadlineAt : now);
  await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "exam.submit", targetType: "exam", targetId: id, details: { kind: "graded", late } });
  return NextResponse.json({ ok: true });
}
