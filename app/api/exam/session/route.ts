import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions, examAttempts } from "@/lib/schema";
import { eq, and } from "drizzle-orm";
import { buildClassicSession } from "@/lib/exam-start";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Return active in-progress session if exists
  const [existing] = await db
    .select()
    .from(examSessions)
    .where(and(eq(examSessions.userId, session.user.id), eq(examSessions.status, "in_progress")))
    .limit(1);

  if (!existing) return NextResponse.json({ session: null });

  return NextResponse.json({
    session: {
      ...existing,
      questionOrder: JSON.parse(existing.questionOrder),
      optionOrders: JSON.parse(existing.optionOrders),
      answers: JSON.parse(existing.answers),
    },
  });
}

export async function POST(_req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;

  // Block if already has a submitted attempt
  const [attempt] = await db
    .select({ id: examAttempts.id })
    .from(examAttempts)
    .where(eq(examAttempts.userId, userId))
    .limit(1);

  if (attempt) return NextResponse.json({ error: "Siz artıq imtahanda iştirak etmisiniz" }, { status: 409 });

  // Abandon any stale in-progress session
  await db
    .update(examSessions)
    .set({ status: "abandoned" })
    .where(and(eq(examSessions.userId, userId), eq(examSessions.status, "in_progress")));

  const groupId = session.user.groupId ?? null;
  const { examId, questionOrder, optionOrders } = await buildClassicSession(groupId);

  if (questionOrder.length === 0) {
    return NextResponse.json({ error: "İmtahan üçün sual tapılmadı" }, { status: 404 });
  }

  const [newSession] = await db.insert(examSessions).values({
    id: crypto.randomUUID(),
    userId,
    examId,
    questionOrder: JSON.stringify(questionOrder),
    optionOrders: JSON.stringify(optionOrders),
    answers: "{}",
    tabSwitches: 0,
    status: "in_progress",
  }).returning();

  await logActivity({
    actorId:    userId,
    actorEmail: session.user.email,
    action:     "exam.start",
    targetType: "exam",
    targetId:   examId ?? undefined,
    details:    { questionCount: questionOrder.length },
  });

  return NextResponse.json({
    session: {
      ...newSession,
      questionOrder,
      optionOrders,
      answers: {},
    },
  }, { status: 201 });
}
