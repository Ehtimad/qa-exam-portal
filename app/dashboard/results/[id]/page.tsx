import { auth } from "@/lib/auth";
import { passPctFor } from "@/lib/pass";
import { parseProctor } from "@/lib/proctor";
import { openReopen } from "@/lib/exam-finish";
import { db } from "@/lib/db";
import { examAttempts, exams } from "@/lib/schema";
import { eq, and } from "drizzle-orm";
import AttemptBreakdown from "@/components/AttemptBreakdown";
import { answersOpen, HIDDEN_NOTE } from "@/lib/answer-reveal";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";

export default async function ResultDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");

  const { id } = await params;

  const [attempt] = await db
    .select()
    .from(examAttempts)
    .where(and(eq(examAttempts.id, id), eq(examAttempts.userId, session.user.id)))
    .limit(1);

  if (!attempt) notFound();
  // opened again by the teacher: the answers are not shown until it is handed in again
  const reopen = await openReopen(attempt.id);
  if (reopen) redirect(reopen.examId ? `/exam?id=${reopen.examId}` : "/exam");

  const [exam] = attempt.examId
    ? await db.select({ title: exams.title, revealAnswers: exams.revealAnswers, isActive: exams.isActive, endsAt: exams.endsAt, deletedAt: exams.deletedAt })
        .from(exams).where(eq(exams.id, attempt.examId)).limit(1)
    : [];
  const showAnswers = !attempt.examId || answersOpen(exam);

  const pct = Math.round((attempt.score / attempt.maxScore) * 100);
  const passPct = await passPctFor(attempt.examId);
  const passed = pct >= passPct;
  const closedBy = parseProctor(attempt.proctor).closedBy;

  const dur = attempt.duration
    ? `${Math.floor(attempt.duration / 60)} dəq ${attempt.duration % 60} san`
    : "–";

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center gap-6">
          <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">← Kabinet</Link>
          <span className="font-semibold text-gray-900">{exam?.title ?? "İmtahan"} — nəticə</span>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 py-8">
        {closedBy && (
          <div className="mb-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-sm text-amber-900">
            {closedBy === "time"
              ? "İmtahanın vaxtı bitdi və imtahan avtomatik bağlandı. Vaxt bitənə qədər seçdiyiniz cavablar qeydə alındı."
              : "Müəllim imtahanı dayandırdı. O ana qədər seçdiyiniz cavablar qeydə alındı."}
          </div>
        )}
        {/* Summary */}
        <div className="card mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <span className={`text-3xl font-bold ${passed ? "text-green-600" : "text-red-600"}`}>
                  {attempt.score}/{attempt.maxScore}
                </span>
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${
                  passed ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"
                }`}>
                  {passed ? "Keçdi" : "Kəsildi"}
                </span>
              </div>
              <p className="text-gray-500 text-sm mt-1">
                {attempt.correctAnswers} düzgün / {attempt.totalQuestions} sual • {pct}% • {dur}
              </p>
              <p className="text-gray-400 text-xs mt-1">
                {new Date(attempt.completedAt).toLocaleString("az-AZ")}
              </p>
            </div>
            <div className="flex flex-col items-end gap-3">
              <div>
                <div className="text-sm text-gray-500">Nəticə</div>
                <div className={`text-5xl font-bold ${pct >= passPct ? "text-green-600" : pct >= 50 ? "text-amber-600" : "text-red-600"}`}>
                  {pct}%
                </div>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/api/user/result/${attempt.id}`}
                  download
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  Nəticəni PDF Yüklə
                </a>
                {passed && (
                  <a
                    href={`/api/user/certificate/${attempt.id}`}
                    download
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-green-400 bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
                  >
                    Sertifikat Yüklə
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Per-question breakdown */}
        {showAnswers
          ? <AttemptBreakdown attempt={attempt} viewer="student" />
          : <div className="card text-sm text-gray-600">{HIDDEN_NOTE[(exam?.revealAnswers ?? "end") as "end" | "never"] ?? HIDDEN_NOTE.end}</div>}
      </div>
    </div>
  );
}
