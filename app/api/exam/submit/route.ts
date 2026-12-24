import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAttempts, examSessions, questions } from "@/lib/schema";
import { calculateExamScore } from "@/lib/scoring";
import { EXAM_MAX_SCORE } from "@/lib/exam-pick";
import { hasAttempt } from "@/lib/exam-start";
import { eq, and, inArray } from "drizzle-orm";
import { z } from "zod";
import { proctorSchema, parseProctor, mergeProctor } from "@/lib/proctor";
import { logActivity } from "@/lib/activity";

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

  let questionOrder: number[];
  let optionOrders: Record<string, number[]>;
  let answers: Record<string, number[]>;
  let tabSwitches: number;
  let proctor = mergeProctor(parseProctor(null), parsed.data.proctor);
  let sessionId: string | null = null;
  let examId: string | null = null;

  // each exam is handed in once
  if (await hasAttempt(userId, examSession?.examId ?? null)) {
    return NextResponse.json({ error: "Siz bu imtahanda artıq iştirak etmisiniz" }, { status: 409 });
  }

  if (examSession) {
    sessionId = examSession.id;
    examId = examSession.examId;
    questionOrder = JSON.parse(examSession.questionOrder);
    optionOrders = JSON.parse(examSession.optionOrders);
    // Merge session answers with any final answers sent in body
    answers = { ...JSON.parse(examSession.answers), ...(parsed.data.answers ?? {}) };
    // the browser sends its running total: the larger of the two counts
    tabSwitches = Math.max(examSession.tabSwitches, parsed.data.tabSwitches ?? 0);
    proctor = mergeProctor(parseProctor(examSession.proctor), parsed.data.proctor);
  } else {
    // Legacy path: no session (old-style direct submission)
    if (!parsed.data.answers) return NextResponse.json({ error: "Cavablar tapılmadı" }, { status: 400 });
    answers = parsed.data.answers;
    const allQs = await db.select({ id: questions.id }).from(questions);
    questionOrder = allQs.map((q) => q.id);
    optionOrders = {};
    for (const q of allQs) {
      const opts = JSON.parse((await db.select({ options: questions.options }).from(questions).where(eq(questions.id, q.id)).limit(1))[0]?.options ?? "[]");
      optionOrders[String(q.id)] = Array.from({ length: opts.length }, (_, i) => i);
    }
    tabSwitches = parsed.data.tabSwitches ?? 0;
  }

  // Load questions from DB
  const dbQs = await db.select({
    id: questions.id,
    type: questions.type,
    points: questions.points,
    correctAnswers: questions.correctAnswers,
  }).from(questions).where(inArray(questions.id, questionOrder));

  // 100-point scale: the raw points of this student's questions are scaled so that
  // a full score is 100, whatever number of questions and points the exam has.
  const rawMax = dbQs.reduce((sum, q) => sum + q.points, 0);
  const dynamicMax = EXAM_MAX_SCORE;

  const { score: rawScore, correctCount } = calculateExamScore(answers, questionOrder, optionOrders, dbQs);
  const score = rawMax > 0 ? Math.round((rawScore * EXAM_MAX_SCORE / rawMax) * 100) / 100 : 0;

  const [inserted] = await db.insert(examAttempts).values({
    id: crypto.randomUUID(),
    userId,
    examId,
    answers: JSON.stringify(answers),
    score,
    maxScore: dynamicMax,
    totalQuestions: questionOrder.length,
    correctAnswers: correctCount,
    tabSwitches,
    proctor: JSON.stringify({ ...proctor, fastAnswers: proctor.fastAnswers.filter((id) => questionOrder.includes(id)) }),
    questionOrder: JSON.stringify(questionOrder),
    optionOrders: JSON.stringify(optionOrders),
    duration: parsed.data.duration,
  }).returning({ id: examAttempts.id });

  if (sessionId) {
    await db.update(examSessions).set({ status: "submitted" }).where(eq(examSessions.id, sessionId));
  }

  await logActivity({
    actorId:    userId,
    actorEmail: session.user.email,
    action:     "exam.submit",
    targetType: "exam",
    targetId:   examId ?? undefined,
    details:    { score, maxScore: dynamicMax, correct: correctCount, pct: Math.round(score / dynamicMax * 100) },
  });

  return NextResponse.json({ score, maxScore: dynamicMax, correct: correctCount, attemptId: inserted.id }, { status: 201 });
}
