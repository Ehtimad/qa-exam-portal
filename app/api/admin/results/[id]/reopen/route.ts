import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAttempts, examSessions } from "@/lib/schema";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { canControlStudent } from "@/lib/exam-staff";
import { logActivity } from "@/lib/activity";
import { revalidatePath } from "next/cache";

const schema = z.object({ minutes: z.number().int().min(1).max(600) });

// Open a handed-in exam again for a few minutes: the student sees their answers,
// changes what they want and hands it in again; the same result is updated.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dəqiqə 1 ilə 600 arasında olmalıdır" }, { status: 400 });

  const { id } = await params;
  const [a] = await db.select().from(examAttempts).where(eq(examAttempts.id, id)).limit(1);
  if (!a || !(await canControlStudent(session, a.userId))) return NextResponse.json({ error: "Tapılmadı" }, { status: 404 });
  if (!a.questionOrder || !a.optionOrders) {
    return NextResponse.json({ error: "Bu köhnə nəticədə sualların sırası saxlanmayıb, yenidən açmaq olmur" }, { status: 400 });
  }
  const [busy] = await db.select({ id: examSessions.id, reopen: examSessions.reopenAttemptId }).from(examSessions)
    .where(and(eq(examSessions.userId, a.userId), inArray(examSessions.status, ["in_progress", "abandoned"]))).limit(1);
  if (busy) {
    return NextResponse.json({ error: busy.reopen === a.id ? "Bu imtahan artıq açıqdır" : "Tələbənin davam edən başqa imtahanı var" }, { status: 409 });
  }

  const deadlineAt = new Date(Date.now() + parsed.data.minutes * 60 * 1000);
  await db.insert(examSessions).values({
    id: crypto.randomUUID(),
    userId: a.userId,
    examId: a.examId,
    questionOrder: a.questionOrder,
    optionOrders: a.optionOrders,
    answers: a.answers,
    tabSwitches: a.tabSwitches,
    proctor: a.proctor,
    elapsedSeconds: a.duration ?? 0,
    status: "in_progress",
    deadlineAt,
    reopenAttemptId: a.id,
  });

  await logActivity({
    actorId: session.user.id, actorEmail: session.user.email, action: "exam.reopen",
    targetType: "exam", targetId: a.examId ?? undefined,
    details: { attemptId: a.id, userId: a.userId, minutes: parsed.data.minutes },
  });
  revalidatePath("/admin/live");
  return NextResponse.json({ ok: true, deadlineAt });
}
