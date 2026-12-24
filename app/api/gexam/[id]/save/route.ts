import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examRuns } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { getRun, loadItems, SAVE_GRACE_MS } from "@/lib/graded-db";
import { cleanAnswers } from "@/lib/graded";
import { mergeEvents } from "@/lib/graded-events";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const run = await getRun(id, session.user.id);
  if (!run) return NextResponse.json({ error: "Aktiv imtahan tapılmadı" }, { status: 404 });
  if (run.status !== "in_progress") return NextResponse.json({ error: "İmtahan artıq bitib", closed: true }, { status: 409 });
  const now = Date.now();
  if (now > run.deadlineAt.getTime() + SAVE_GRACE_MS) return NextResponse.json({ error: "Vaxt bitib", closed: true }, { status: 409 });

  const body = await req.json().catch(() => ({}));
  const items = await loadItems(id);
  const answers = cleanAnswers(items, body?.answers ?? {});
  const events = mergeEvents(run.events, body?.events);
  await db.update(examRuns).set({ answers: JSON.stringify(answers), events: JSON.stringify(events), lastSavedAt: new Date(now) })
    .where(eq(examRuns.id, run.id));
  return NextResponse.json({ ok: true, serverNow: now, deadline: run.deadlineAt.getTime() });
}
