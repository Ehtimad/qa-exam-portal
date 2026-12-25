import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAttempts, exams, questions, users } from "@/lib/schema";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import Link from "next/link";
import { canViewAnalytics } from "@/lib/rbac";
import { similarPairs, MIN_SAME_WRONG, MIN_SHARE } from "@/lib/answer-similarity";

export const revalidate = 0;

export default async function SimilarAnswersPage({ searchParams }: { searchParams: Promise<{ exam?: string }> }) {
  const session = await auth();
  if (!session || !canViewAnalytics(session.user.role)) redirect("/admin");
  const isTeacher = session.user.role === "teacher";

  const examList = await db.select({ id: exams.id, title: exams.title }).from(exams)
    .where(and(eq(exams.kind, "classic"), isTeacher ? eq(exams.teacherId, session.user.id) : undefined))
    .orderBy(desc(exams.createdAt));
  const { exam = examList[0]?.id ?? "" } = await searchParams;

  const rows = exam ? await db.select({
    id: examAttempts.id, userId: examAttempts.userId, answers: examAttempts.answers, questionOrder: examAttempts.questionOrder,
    optionOrders: examAttempts.optionOrders, score: examAttempts.score, maxScore: examAttempts.maxScore,
    name: users.name, email: users.email, group: users.groupName,
  }).from(examAttempts).leftJoin(users, eq(examAttempts.userId, users.id))
    .where(and(eq(examAttempts.examId, exam), isNotNull(examAttempts.questionOrder),
      isTeacher ? eq(users.teacherId, session.user.id) : undefined))
    .limit(1000) : [];

  const attempts = rows.map((r) => ({
    id: r.id, userId: r.userId, answers: JSON.parse(r.answers || "{}"),
    questionOrder: JSON.parse(r.questionOrder || "[]") as number[], optionOrders: JSON.parse(r.optionOrders || "{}"),
  }));
  const ids = [...new Set(attempts.flatMap((a) => a.questionOrder))];
  const qRows = ids.length ? await db.select({ id: questions.id, text: questions.text, type: questions.type, points: questions.points,
    correctAnswers: questions.correctAnswers, options: questions.options }).from(questions).where(inArray(questions.id, ids)) : [];
  const qs = qRows.map((q) => ({ ...q, correctAnswers: JSON.parse(q.correctAnswers) as number[], options: JSON.parse(q.options) as string[] }));
  const qText = new Map(qs.map((q) => [q.id, q.text]));
  const pairs = similarPairs(qs, attempts);
  const who = new Map(rows.map((r) => [r.id, r]));

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">Oxşar cavablar</h1>
      <p className="text-gray-500 text-sm mt-1 mb-5">
        Eyni imtahanda eyni suallarda eyni səhv variantı seçən tələbə cütləri. Düzgün cavablar hamıda üst-üstə düşür, ona görə sayılmır.
        Siyahıya ən azı {MIN_SAME_WRONG} eyni səhv olan və səhvlərinin {MIN_SHARE}%-i üst-üstə düşən cütlər düşür.
        Bu köçürmənin sübutu deyil, yoxlamaq üçün işarədir.
      </p>

      <form className="flex flex-wrap gap-3 items-end mb-5">
        <label className="text-sm">
          <span className="block text-gray-600 mb-1">İmtahan</span>
          <select name="exam" defaultValue={exam} className="border border-gray-300 rounded-lg px-3 py-2 text-sm min-w-56">
            {examList.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        <button className="btn-primary py-2 px-4 text-sm">Göstər</button>
      </form>

      {pairs.length === 0 ? (
        <div className="card text-center text-gray-500 py-10">
          {rows.length < 2 ? "Bu imtahanda müqayisə üçün kifayət qədər nəticə yoxdur." : `${rows.length} nəticə yoxlandı: şübhəli oxşarlıq tapılmadı.`}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">{rows.length} nəticə yoxlandı, {pairs.length} cüt tapıldı.</p>
          {pairs.slice(0, 200).map((p) => {
            const a = who.get(p.a)!, b = who.get(p.b)!;
            return (
              <div key={`${p.a}-${p.b}`} className="card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-6 text-sm">
                    {[a, b].map((s) => (
                      <Link key={s.id} href={`/admin/results/${s.id}`} className="hover:underline">
                        <span className="font-medium text-gray-900">{s.name ?? s.email}</span>
                        <span className="text-gray-500">{s.group ? ` · ${s.group}` : ""} · {s.score}/{s.maxScore}</span>
                      </Link>
                    ))}
                  </div>
                  <span className={`text-xs font-semibold px-2 py-1 rounded-full ${p.share >= 80 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                    {p.sameWrong} eyni səhv · səhvlərin {p.share}%-i
                  </span>
                </div>
                <details className="mt-2 text-xs text-gray-600">
                  <summary className="cursor-pointer">Eyni səhv cavablanan suallar ({p.sameWrong} / ortaq {p.common})</summary>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5">
                    {p.questionIds.map((id) => <li key={id}>#{id} {(qText.get(id) ?? "").slice(0, 120)}</li>)}
                  </ul>
                </details>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
