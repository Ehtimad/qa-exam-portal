import { auth } from "@/lib/auth";
import { passPctFor } from "@/lib/pass";
import { parseProctor, proctorFlags } from "@/lib/proctor";
import { db } from "@/lib/db";
import { examAttempts, examSessions, users } from "@/lib/schema";
import { and, eq, inArray } from "drizzle-orm";
import { redirect, notFound } from "next/navigation";
import AttemptBreakdown from "@/components/AttemptBreakdown";
import { ResetAttemptButton, ReopenAttemptButton } from "../ResetButton";

export default async function AdminResultDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const { id } = await params;

  const [attempt] = await db
    .select({
      id: examAttempts.id,
      examId: examAttempts.examId,
      answers: examAttempts.answers,
      questionOrder: examAttempts.questionOrder,
      optionOrders: examAttempts.optionOrders,
      score: examAttempts.score,
      tabSwitches: examAttempts.tabSwitches,
      proctor: examAttempts.proctor,
      maxScore: examAttempts.maxScore,
      correctAnswers: examAttempts.correctAnswers,
      totalQuestions: examAttempts.totalQuestions,
      duration: examAttempts.duration,
      completedAt: examAttempts.completedAt,
      userName: users.name,
      userEmail: users.email,
      userGroup: users.groupName,
    })
    .from(examAttempts)
    .leftJoin(users, eq(examAttempts.userId, users.id))
    .where(eq(examAttempts.id, id))
    .limit(1);

  if (!attempt) notFound();
  // opened again and not handed in yet
  const [reopenRow] = await db.select({ deadlineAt: examSessions.deadlineAt }).from(examSessions)
    .where(and(eq(examSessions.reopenAttemptId, attempt.id), inArray(examSessions.status, ["in_progress", "abandoned"]))).limit(1);

  const pct = Math.round((attempt.score / attempt.maxScore) * 100);
  const passPct = await passPctFor(attempt.examId);
  const passed = pct >= passPct;
  const dur = attempt.duration
    ? `${Math.floor(attempt.duration / 60)} dəq ${attempt.duration % 60} san`
    : "–";

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Student info + summary */}
        <div className="card mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <p className="font-semibold text-gray-900 text-lg">{attempt.userName ?? "–"}</p>
              <p className="text-gray-500 text-sm">{attempt.userEmail}</p>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 mt-1">
                {attempt.userGroup ?? "–"}
              </span>
              <p className="text-gray-400 text-xs mt-2">
                {new Date(attempt.completedAt).toLocaleString("az-AZ")} • {dur}
              </p>
            </div>
            <div className="flex flex-col items-end gap-3">
              <div className="text-center">
                <div className={`text-3xl font-bold ${passed ? "text-green-600" : "text-red-600"}`}>
                  {attempt.score}/{attempt.maxScore}
                </div>
                <div className={`text-sm font-medium ${pct >= passPct ? "text-green-600" : pct >= 50 ? "text-amber-600" : "text-red-600"}`}>
                  {pct}% — {passed ? "Keçdi" : "Kəsildi"}
                </div>
                <div className="text-xs text-gray-500">{attempt.correctAnswers}/{attempt.totalQuestions} düzgün</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={`/api/user/result/${attempt.id}`} download
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
                  PDF Yüklə
                </a>
                {passed && (
                  <a href={`/api/user/certificate/${attempt.id}`} download
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-green-400 bg-green-50 text-green-700 hover:bg-green-100">
                    Sertifikat
                  </a>
                )}
                <ReopenAttemptButton attemptId={attempt.id} openUntil={reopenRow?.deadlineAt ? new Date(reopenRow.deadlineAt).toISOString() : null} />
                <ResetAttemptButton attemptId={attempt.id} />
              </div>
            </div>
          </div>
        </div>

        {/* Proctoring signals */}
        {(() => {
          const flags = proctorFlags(parseProctor(attempt.proctor), attempt.tabSwitches, attempt.totalQuestions);
          return (
            <div className={`card mb-6 ${flags.length ? "border-amber-300 bg-amber-50" : ""}`}>
              <h3 className="font-semibold text-gray-900 mb-2">İmtahan nəzarəti</h3>
              {flags.length === 0
                ? <p className="text-sm text-green-700">Şübhəli hərəkət qeydə alınmayıb.</p>
                : <ul className="text-sm text-amber-800 list-disc pl-5 space-y-0.5">{flags.map((f) => <li key={f}>{f}</li>)}</ul>}
              <p className="text-xs text-gray-400 mt-2">Bunlar siqnaldır, sübut deyil: qərardan əvvəl tələbə ilə danışın.</p>
            </div>
          );
        })()}

        {/* Per-question breakdown */}
        <AttemptBreakdown attempt={attempt} viewer="staff" />
      </div>
  );
}
