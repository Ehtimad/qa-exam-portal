import { auth } from "@/lib/auth";
import { closeExpired } from "@/lib/exam-finish";
import { pendingSurveyCount } from "@/lib/surveys";
import { passPctLookupAll, validPassPct } from "@/lib/pass";
import { db } from "@/lib/db";
import { examAttempts, examSessions, examQuestions, exams, questions, users } from "@/lib/schema";
import { eq, desc, and, isNull, inArray, sql } from "drizzle-orm";
import { listClassicExamsForGroup, examWindowState } from "@/lib/exam-start";
import { fmtDateTime } from "@/lib/format";
import { countGroups, EXAM_MAX_SCORE } from "@/lib/exam-pick";
import { redirect } from "next/navigation";
import Link from "next/link";
import StudentNav from "@/components/StudentNav";
import { signOut } from "@/lib/auth";
import Heartbeat from "@/components/Heartbeat";
import AdsBanner from "@/components/AdsBanner";
import AutoRefresh from "@/components/AutoRefresh";
import NotificationBell from "@/components/NotificationBell";
import NavBadges from "@/components/NavBadges";

type ExamCard = {
  id: string; title: string; questionCount: number; timeLimitMinutes: number | null; passPct: number;
  startsAt: Date | null; endsAt: Date | null;
  state: "open" | "not_started" | "ended"; attemptId: string | null; inProgress: boolean;
};

function rank(c: ExamCard): number {
  if (c.inProgress) return 0;
  if (c.attemptId) return 3;
  if (c.state === "open") return 1;
  return 2;
}

/** Every active exam of the student's group with its status for this student. */
async function getExamCards(userId: string, groupId: string | null, activeExamId: string | null): Promise<ExamCard[]> {
  try {
    const list = await listClassicExamsForGroup(groupId, userId);
    if (list.length === 0) return [];
    const ids = list.map((e) => e.id);
    const rows = await db.select({ examId: examQuestions.examId, id: questions.id, similarGroup: questions.similarGroup, lecture: sql<string>`${questions.category} || '|' || ${questions.lectureId}` })
      .from(examQuestions)
      .innerJoin(questions, eq(examQuestions.questionId, questions.id))
      .where(and(inArray(examQuestions.examId, ids), isNull(questions.deletedAt)));
    const mine = await db.select({ id: examAttempts.id, examId: examAttempts.examId, completedAt: examAttempts.completedAt })
      .from(examAttempts).where(eq(examAttempts.userId, userId));
    // an old attempt without exam_id counts for the exams that existed when it was handed in
    const attemptFor = (e: { id: string; createdAt: Date }) =>
      mine.find((m) => m.examId === e.id)?.id
      ?? mine.find((m) => !m.examId && e.createdAt <= m.completedAt)?.id
      ?? null;
    return list.map((e) => {
      const pool = rows.filter((r) => r.examId === e.id);
      return {
        id: e.id, title: e.title, timeLimitMinutes: e.timeLimitMinutes, startsAt: e.startsAt, endsAt: e.endsAt,
        passPct: validPassPct(e.passPct) ?? 70,
        questionCount: e.questionCount ? Math.min(e.questionCount, countGroups(pool)) : pool.length,
        state: examWindowState(e),
        attemptId: attemptFor(e),
        inProgress: activeExamId === e.id,
      };
    })
      // ended exams the student never took are not worth showing
      .filter((c) => !(c.state === "ended" && !c.attemptId && !c.inProgress))
      // what can be done now first: unfinished, open and not taken, then upcoming, then taken
      .sort((x, y) => rank(x) - rank(y));
  } catch {
    return [];
  }
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  // an exam whose time ran out while the student was away is closed with the saved answers
  await closeExpired({ userId: session.user.id });

  const [userRow] = await db.select({ groupId: users.groupId }).from(users).where(eq(users.id, session.user.id)).limit(1);
  const groupId = userRow?.groupId ?? null;

  const attempts = await db
    .select()
    .from(examAttempts)
    .where(eq(examAttempts.userId, session.user.id))
    .orderBy(desc(examAttempts.completedAt))
    .limit(10);

  const { error: startError } = await searchParams;
  const passOf = await passPctLookupAll();

  const [activeSession] = await db
    .select({ id: examSessions.id, examId: examSessions.examId })
    .from(examSessions)
    .where(and(eq(examSessions.userId, session.user.id), eq(examSessions.status, "in_progress")))
    .limit(1);

  const examCards = await getExamCards(session.user.id, groupId, activeSession?.examId ?? null);
  const examTitles = new Map(examCards.map((c) => [c.id, c.title]));
  const attemptExamIds = attempts.map((a) => a.examId).filter((x): x is string => !!x && !examTitles.has(x));
  if (attemptExamIds.length > 0) {
    const more = await db.select({ id: exams.id, title: exams.title }).from(exams).where(inArray(exams.id, attemptExamIds));
    for (const e of more) examTitles.set(e.id, e.title);
  }

  const hasAttempt = attempts.length > 0;
  // percentages: older attempts are out of 500 or the raw total, newer ones out of 100
  const bestPct = hasAttempt ? Math.max(...attempts.map((a) => Math.round((a.score / a.maxScore) * 100))) : 0;
  const hasActiveSession = !!activeSession;
  const pendingSurveys = await pendingSurveyCount(session.user.id);

  return (
    <div className="min-h-screen bg-gray-50">
      <Heartbeat />
      <AutoRefresh />
      <StudentNav user={session.user} active="/dashboard" />

      <div className="max-w-5xl mx-auto px-4 py-8">
        <AdsBanner />

        <h1 className="text-2xl font-bold text-gray-900 mb-6">Şəxsi Kabinet</h1>

        {pendingSurveys > 0 && (
          <Link href="/dashboard/surveys" className="flex items-center justify-between gap-3 mb-6 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100">
            <span className="text-sm font-medium">📝 Sizi {pendingSurveys} yeni sorğu gözləyir</span>
            <span className="text-sm font-semibold whitespace-nowrap">Cavabla →</span>
          </Link>
        )}

        <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6 sm:mb-8">
          <div className="card text-center !p-3 sm:!p-6">
            <div className="text-2xl sm:text-3xl font-bold text-blue-600">{attempts.length}</div>
            <div className="text-gray-500 text-xs sm:text-sm mt-1">İmtahan cəhdi</div>
          </div>
          <div className="card text-center !p-3 sm:!p-6">
            <div className="text-2xl sm:text-3xl font-bold text-green-600">{hasAttempt ? `${bestPct}%` : "–"}</div>
            <div className="text-gray-500 text-xs sm:text-sm mt-1">Ən yüksək nəticə</div>
          </div>
          <div className="card text-center !p-3 sm:!p-6">
            <div className="text-2xl sm:text-3xl font-bold text-purple-600">{EXAM_MAX_SCORE}</div>
            <div className="text-gray-500 text-xs sm:text-sm mt-1">Maksimum bal</div>
          </div>
        </div>

        {startError && (
          <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">{startError}</div>
        )}

        <h2 className="text-lg font-semibold text-gray-900 mb-3">İmtahanlar</h2>
        {examCards.length === 0 && (
          <div className="card mb-8 text-sm text-gray-500 text-center">Hazırda sizin üçün aktiv imtahan yoxdur</div>
        )}
        <div className="space-y-3 mb-8">
          {examCards.map((c) => (
            <div key={c.id} className="card">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-gray-900">{c.title}</h3>
                  <p className="text-gray-500 text-sm mt-1">
                    {c.questionCount} sual
                    {c.timeLimitMinutes ? ` · ${c.timeLimitMinutes} dəq` : ""}
                    {` · Maksimum ${EXAM_MAX_SCORE} bal · Keçid ${c.passPct}%`}
                  </p>
                  {(c.startsAt || c.endsAt) && (
                    <p className="text-gray-400 text-xs mt-1">
                      {c.startsAt ? `Başlama: ${fmtDateTime(c.startsAt)}` : ""}
                      {c.startsAt && c.endsAt ? " · " : ""}
                      {c.endsAt ? `Bitmə: ${fmtDateTime(c.endsAt)}` : ""}
                    </p>
                  )}
                </div>
                {c.inProgress ? (
                  <div className="sm:text-right">
                    <Link href={`/exam?id=${c.id}`} className="btn-primary bg-amber-600 hover:bg-amber-700 inline-block text-center">Davam et →</Link>
                    <p className="text-xs text-amber-600 mt-1">Yarımçıq imtahan</p>
                  </div>
                ) : c.attemptId ? (
                  <div className="sm:text-right">
                    <Link href={`/dashboard/results/${c.attemptId}`} className="inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-medium bg-gray-100 text-gray-600 hover:bg-gray-200">
                      İştirak etdiniz · nəticə →
                    </Link>
                  </div>
                ) : c.state === "not_started" ? (
                  <span className="text-sm text-gray-500 sm:text-right">Hələ başlamayıb</span>
                ) : c.state === "ended" ? (
                  <span className="text-sm text-gray-500 sm:text-right">Vaxtı bitib</span>
                ) : activeSession ? (
                  <span className="text-xs text-gray-500 sm:text-right sm:max-w-[12rem]">Əvvəlcə yarımçıq imtahanı bitirin</span>
                ) : (
                  <Link href={`/exam?id=${c.id}`} className="btn-primary text-center">İmtahana başla →</Link>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Keçmiş nəticələr</h2>
          {attempts.length === 0 ? (
            <p className="text-gray-500 text-sm text-center py-8">Hələ heç bir imtahan verməmisiniz</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left py-2 text-gray-500 font-medium">İmtahan</th>
                    <th className="text-left py-2 text-gray-500 font-medium">Tarix</th>
                    <th className="text-right py-2 text-gray-500 font-medium">Bal</th>
                    <th className="text-right py-2 text-gray-500 font-medium">Faiz</th>
                    <th className="text-right py-2 text-gray-500 font-medium">Düzgün</th>
                    <th className="text-right py-2 text-gray-500 font-medium">Müddət</th>
                    <th className="text-right py-2 text-gray-500 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((attempt) => {
                    const pct = Math.round((attempt.score / attempt.maxScore) * 100);
                    const dur = attempt.duration
                      ? `${Math.floor(attempt.duration / 60)} dəq ${attempt.duration % 60} san`
                      : "–";
                    return (
                      <tr key={attempt.id} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="py-3 pr-3 text-gray-900">{(attempt.examId && examTitles.get(attempt.examId)) || "İmtahan"}</td>
                        <td className="py-3 text-gray-600 whitespace-nowrap">{fmtDateTime(attempt.completedAt)}</td>
                        <td className="py-3 text-right font-semibold text-blue-600">
                          {attempt.score}/{attempt.maxScore}
                        </td>
                        <td className="py-3 text-right">
                          <span className={`font-medium ${pct >= passOf(attempt.examId) ? "text-green-600" : pct >= 50 ? "text-amber-600" : "text-red-600"}`}>
                            {pct}%
                          </span>
                        </td>
                        <td className="py-3 text-right text-gray-600">
                          {attempt.correctAnswers}/{attempt.totalQuestions}
                        </td>
                        <td className="py-3 text-right text-gray-500">{dur}</td>
                        <td className="py-3 text-right">
                          <Link href={`/dashboard/results/${attempt.id}`}
                            className="text-xs text-blue-600 hover:text-blue-800 font-medium">
                            Detallı bax →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
