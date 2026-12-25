import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { parseProctor } from "@/lib/proctor";
import ExamClient from "./ExamClient";
import { db } from "@/lib/db";
import { questions, users } from "@/lib/schema";
import { eq, inArray } from "drizzle-orm";
import { startOrResumeClassic } from "@/lib/exam-start";
import { markBack, secondsLeft } from "@/lib/exam-finish";
import { logActivity } from "@/lib/activity";
import { scaledPoints } from "@/lib/exam-pick";

export default async function ExamPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");

  const { id: examId } = await searchParams;
  // the group from the database: the one in the login token can be out of date
  const [userRow] = await db.select({ groupId: users.groupId }).from(users).where(eq(users.id, session.user.id)).limit(1);

  const started = await startOrResumeClassic({ id: session.user.id, groupId: userRow?.groupId ?? null }, examId);
  if (!started.ok) {
    // closed because the time ran out: show the result with the saved answers
    if (started.closedAttemptId) redirect(`/dashboard/results/${started.closedAttemptId}?closed=time`);
    redirect(`/dashboard?error=${encodeURIComponent(started.error)}`);
  }

  const examSession = started.session;
  // back on the page: no longer "away"
  if (examSession.leftAt) await markBack(examSession.id);
  const timeLimitMinutes = started.exam?.timeLimitMinutes ?? null;
  const examTitle = started.exam?.title ?? null;

  if (!started.resumed) {
    await logActivity({
      actorId: session.user.id, actorEmail: session.user.email, action: "exam.start",
      targetType: "exam", targetId: examSession.examId ?? undefined,
      details: { questionCount: (JSON.parse(examSession.questionOrder) as number[]).length },
    });
  }

  const questionOrder: number[] = JSON.parse(examSession.questionOrder);
  const optionOrders: Record<string, number[]> = JSON.parse(examSession.optionOrders);
  const answers: Record<string, number[]> = JSON.parse(examSession.answers);

  // Load DB questions
  const dbQs = await db
    .select({ id: questions.id, text: questions.text, type: questions.type, options: questions.options, points: questions.points })
    .from(questions)
    .where(inArray(questions.id, questionOrder));

  // shown on the 100 scale: each question's share of this student's 100 points
  const rawMax = dbQs.reduce((sum, q) => sum + q.points, 0);
  const parsedQuestions = dbQs.map((q) => ({
    ...q,
    points: scaledPoints(q.points, rawMax),
    options: JSON.parse(q.options) as string[],
  }));

  return (
    <ExamClient
      session={{
        id: examSession.id,
        examId: examSession.examId,
        questionOrder,
        optionOrders,
        answers,
        tabSwitches: examSession.tabSwitches,
        elapsedSeconds: examSession.elapsedSeconds,
        proctor: parseProctor(examSession.proctor),
      }}
      questions={parsedQuestions}
      timeLimitMinutes={timeLimitMinutes}
      secondsLeft={secondsLeft(examSession.deadlineAt)}
      reopened={!!examSession.reopenAttemptId}
      examTitle={examTitle}
    />
  );
}
