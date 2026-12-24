import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examRuns } from "@/lib/schema";
import { getAccess, getGradedExam, getRun, loadItems } from "@/lib/graded-db";
import { shuffle } from "@/lib/graded";
import { logActivity } from "@/lib/activity";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const exam = await getGradedExam(id);
  if (!exam) return NextResponse.json({ error: "İmtahan tapılmadı" }, { status: 404 });
  const access = await getAccess(id, session.user.id);
  if (access !== "take") return NextResponse.json({ error: "Bu imtahanı yazmaq üçün icazəniz yoxdur" }, { status: 403 });
  if (!exam.isActive) return NextResponse.json({ error: "İmtahan hələ açılmayıb" }, { status: 409 });
  if (await getRun(id, session.user.id)) return NextResponse.json({ error: "Siz bu imtahana artıq başlamısınız" }, { status: 409 });

  const items = await loadItems(id);
  if (!items.length) return NextResponse.json({ error: "İmtahanda sual yoxdur" }, { status: 409 });

  // Per-student order: sections keep their order, questions inside a section and options are shuffled.
  const sectionOrder = [...new Set(items.map((i) => i.section))];
  const order = sectionOrder.flatMap((s) => {
    const inSec = items.filter((i) => i.section === s).map((i) => i.id);
    return exam.shuffleQuestions ? shuffle(inSec) : inSec;
  });
  const optionOrders: Record<string, string[]> = {};
  for (const it of items) if (it.options.length) optionOrders[it.id] = exam.shuffleOptions ? shuffle(it.options.map((o) => o.id)) : it.options.map((o) => o.id);

  const minutes = exam.timeLimitMinutes ?? 90;
  const now = new Date();
  try {
    await db.insert(examRuns).values({
      id: crypto.randomUUID(), examId: id, userId: session.user.id, status: "in_progress",
      startedAt: now, deadlineAt: new Date(now.getTime() + minutes * 60_000), lastSavedAt: now,
      itemOrder: JSON.stringify(order), optionOrders: JSON.stringify(optionOrders),
    });
  } catch {
    // unique (exam_id, user_id): a parallel request already created the run
    return NextResponse.json({ error: "Siz bu imtahana artıq başlamısınız" }, { status: 409 });
  }
  await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "exam.start", targetType: "exam", targetId: id, details: { kind: "graded" } });
  return NextResponse.json({ ok: true }, { status: 201 });
}
