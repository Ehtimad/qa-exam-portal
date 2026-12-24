import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions, users } from "@/lib/schema";
import { eq, and } from "drizzle-orm";
import { startOrResumeClassic } from "@/lib/exam-start";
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

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const examId = typeof body?.examId === "string" ? body.examId : null;
  const [userRow] = await db.select({ groupId: users.groupId }).from(users).where(eq(users.id, session.user.id)).limit(1);

  const started = await startOrResumeClassic({ id: session.user.id, groupId: userRow?.groupId ?? null }, examId);
  if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });

  const s = started.session;
  if (!started.resumed) {
    await logActivity({
      actorId: session.user.id, actorEmail: session.user.email, action: "exam.start",
      targetType: "exam", targetId: s.examId ?? undefined,
      details: { questionCount: (JSON.parse(s.questionOrder) as number[]).length },
    });
  }

  return NextResponse.json({
    session: {
      ...s,
      questionOrder: JSON.parse(s.questionOrder),
      optionOrders: JSON.parse(s.optionOrders),
      answers: JSON.parse(s.answers),
    },
  }, { status: started.resumed ? 200 : 201 });
}
