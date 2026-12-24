import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import ExamClient from "./ExamClient";
import { db } from "@/lib/db";
import { examAttempts, examSessions, exams, questions } from "@/lib/schema";
import { and, eq, inArray } from "drizzle-orm";
import { buildClassicSession } from "@/lib/exam-start";
import { scaledPoints } from "@/lib/exam-pick";

export default async function ExamPage() {
  const session = await auth();
  if (!session) redirect("/auth/signin");

  const userId = session.user.id;

  // Block if already submitted
  const [attempt] = await db
    .select({ id: examAttempts.id })
    .from(examAttempts)
    .where(eq(examAttempts.userId, userId))
    .limit(1);

  if (attempt) redirect("/dashboard");

  // Look for active in-progress session
  let examSession = await db
    .select()
    .from(examSessions)
    .where(and(eq(examSessions.userId, userId), eq(examSessions.status, "in_progress")))
    .then((rows) => rows[0] ?? null);

  let timeLimitMinutes: number | null = null;
  let examTitle: string | null = null;

  if (!examSession) {
    const groupId = session.user.groupId ?? null;
    const built = await buildClassicSession(groupId);
    if (built.questionOrder.length === 0) {
      redirect("/dashboard?error=no_exam");
    }
    const { examId, questionOrder, optionOrders } = built;
    timeLimitMinutes = built.exam?.timeLimitMinutes ?? null;
    examTitle = built.exam?.title ?? null;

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

    examSession = newSession;
  } else {
    // Load time limit from exam
    if (examSession.examId) {
      const [exam] = await db.select({ timeLimitMinutes: exams.timeLimitMinutes, title: exams.title }).from(exams).where(eq(exams.id, examSession.examId)).limit(1);
      timeLimitMinutes = exam?.timeLimitMinutes ?? null;
      examTitle = exam?.title ?? null;
    }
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
      }}
      questions={parsedQuestions}
      timeLimitMinutes={timeLimitMinutes}
      examTitle={examTitle}
    />
  );
}
