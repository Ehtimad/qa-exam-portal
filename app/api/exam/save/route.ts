import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAttempts, examSessions } from "@/lib/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { finishSession, GRACE_SECONDS, markLeft, secondsLeft } from "@/lib/exam-finish";
import { cleanExamAnswers } from "@/lib/scoring";
import { deviceOf, deviceState, ipOf, noteOtherDevice, OTHER_DEVICE_ERROR } from "@/lib/exam-device";
import { z } from "zod";
import { proctorSchema, parseProctor, mergeProctor } from "@/lib/proctor";

const schema = z.object({
  answers: z.record(z.string(), z.array(z.number())),
  tabSwitches: z.number().int().min(0).optional(),
  elapsedSeconds: z.number().int().min(0).optional(),
  proctor: proctorSchema.optional(),
  // the page is being closed or left with «Sonra davam et»
  left: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Yanlış format" }, { status: 400 });

  const [existing] = await db
    .select({ id: examSessions.id, proctor: examSessions.proctor, tabSwitches: examSessions.tabSwitches, deadlineAt: examSessions.deadlineAt,
      questionOrder: examSessions.questionOrder, optionOrders: examSessions.optionOrders, deviceId: examSessions.deviceId })
    .from(examSessions)
    .where(and(eq(examSessions.userId, session.user.id), eq(examSessions.status, "in_progress")))
    .limit(1);

  if (!existing) {
    // closed meanwhile (time over or stopped by the teacher): send the browser to the result
    const [last] = await db.select({ id: examAttempts.id }).from(examAttempts)
      .where(eq(examAttempts.userId, session.user.id)).orderBy(desc(examAttempts.completedAt)).limit(1);
    return NextResponse.json({ error: "Aktiv sessiya tapılmadı", closed: true, attemptId: last?.id ?? null }, { status: 404 });
  }
  // a second device may not write into the exam
  if (deviceState(existing, deviceOf(req)) === "other") {
    await noteOtherDevice(existing.id, { id: session.user.id, email: session.user.email }, ipOf(req));
    return NextResponse.json({ error: OTHER_DEVICE_ERROR, otherDevice: true }, { status: 423 });
  }
  // time is over: close with what was saved in time, the late answers are not taken
  if (existing.deadlineAt && Date.now() > existing.deadlineAt.getTime() + GRACE_SECONDS * 1000) {
    const done = await finishSession(existing.id, { closedBy: "time" });
    return NextResponse.json({ closed: true, attemptId: done?.attemptId ?? null }, { status: 409 });
  }

  const updates: Record<string, unknown> = {
    answers: JSON.stringify(cleanExamAnswers(parsed.data.answers, JSON.parse(existing.questionOrder), JSON.parse(existing.optionOrders))),
    lastActiveAt: new Date(),
  };
  if (parsed.data.tabSwitches !== undefined) {
    updates.tabSwitches = Math.max(existing.tabSwitches, parsed.data.tabSwitches);
  }
  if (parsed.data.elapsedSeconds !== undefined) {
    // never go back: a late or duplicate save must not give time back
    updates.elapsedSeconds = sql`GREATEST(${examSessions.elapsedSeconds}, ${parsed.data.elapsedSeconds})`;
  }

  if (parsed.data.proctor) {
    updates.proctor = JSON.stringify(mergeProctor(parseProctor(existing.proctor), parsed.data.proctor));
  }

  await db.update(examSessions).set(updates).where(eq(examSessions.id, existing.id));
  if (parsed.data.left) await markLeft(existing.id);
  return NextResponse.json({ success: true, secondsLeft: secondsLeft(existing.deadlineAt) });
}
