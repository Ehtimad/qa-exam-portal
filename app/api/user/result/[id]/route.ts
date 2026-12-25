import { NextRequest, NextResponse } from "next/server";
import { passPctFor } from "@/lib/pass";
import { auth } from "@/lib/auth";
import { loadAttemptQuestions, scoreRows } from "@/lib/attempt-view";
import { getAttemptForPdf } from "@/lib/attempt-access";
import { answersOpenFor } from "@/lib/answer-reveal";
import { pdfResponse } from "@/lib/pdf/doc";
import { drawResultPdf } from "@/lib/pdf/result";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const found = await getAttemptForPdf(id, session);
  if (!found) return NextResponse.json({ error: "Tapılmadı" }, { status: 404 });
  const { attempt } = found;

  // the right answers stay out of the student's PDF until the exam lets them be seen
  const hide = found.viewer === "student" && !await answersOpenFor(attempt.examId);
  const { rows, optionOrders } = hide ? { rows: [], optionOrders: {} } : await loadAttemptQuestions(attempt);
  const scored = scoreRows(rows, optionOrders, JSON.parse(attempt.answers), attempt.maxScore);

  const doc = drawResultPdf({
    id: attempt.id,
    title: found.examTitle ?? "QA İmtahanı",
    studentName: found.studentName,
    groupName: found.groupName,
    completedAt: attempt.completedAt,
    score: attempt.score, maxScore: attempt.maxScore,
    correctAnswers: attempt.correctAnswers, totalQuestions: attempt.totalQuestions,
    duration: attempt.duration,
    viewer: found.viewer,
    passPct: await passPctFor(attempt.examId),
    questions: scored.map(({ q, given, earned, points, status }) => ({
      text: q.text, options: q.options, correctAnswers: q.correctAnswers, explanation: q.explanation,
      given, earned, points, status,
    })),
  });
  return pdfResponse(doc, `netice-${attempt.id}.pdf`);
}
