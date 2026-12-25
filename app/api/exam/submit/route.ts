import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions } from "@/lib/schema";
import { hasAttempt } from "@/lib/exam-start";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { proctorSchema } from "@/lib/proctor";
import { finishSession, GRACE_SECONDS } from "@/lib/exam-finish";
import { deviceOf, deviceState, ipOf, noteOtherDevice, OTHER_DEVICE_ERROR } from "@/lib/exam-device";

const schema = z.object({
  answers: z.record(z.string(), z.array(z.number())).optional(),
  tabSwitches: z.number().int().min(0).optional(),
  duration: z.number().optional(),
  proctor: proctorSchema.optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Yanlış məlumat formatı" }, { status: 400 });

  // Load active session
  const [examSession] = await db
    .select()
    .from(examSessions)
    .where(and(eq(examSessions.userId, userId), eq(examSessions.status, "in_progress")))
    .limit(1);

  if (examSession) {
    if (deviceState(examSession, deviceOf(req)) === "other") {
      await noteOtherDevice(examSession.id, { id: userId, email: session.user.email }, ipOf(req));
      return NextResponse.json({ error: OTHER_DEVICE_ERROR, otherDevice: true }, { status: 423 });
    }
    // each exam is handed in once (a reopened one updates its own attempt)
    if (!examSession.reopenAttemptId && await hasAttempt(userId, examSession.examId ?? null)) {
      return NextResponse.json({ error: "Siz bu imtahanda artıq iştirak etmisiniz" }, { status: 409 });
    }
    // past the deadline: only the answers saved in time count
    const late = !!examSession.deadlineAt && Date.now() > examSession.deadlineAt.getTime() + GRACE_SECONDS * 1000;
    const done = await finishSession(examSession.id, late
      ? { closedBy: "time" }
      : {
          answers: parsed.data.answers, tabSwitches: parsed.data.tabSwitches, proctor: parsed.data.proctor,
          duration: parsed.data.duration, actor: { id: userId, email: session.user.email },
        });
    if (!done) return NextResponse.json({ error: "İmtahan artıq bağlanıb" }, { status: 409 });
    return NextResponse.json({ ...done, late }, { status: 201 });
  }

  // No running exam: nothing to hand in. (An old direct hand-in scored the whole question
  // bank and showed every answer on the result page, so it is closed.)
  return NextResponse.json({ error: "Aktiv imtahan tapılmadı" }, { status: 404 });
}
