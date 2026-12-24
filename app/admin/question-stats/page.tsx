import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAttempts, exams, questions, users } from "@/lib/schema";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import Link from "next/link";
import { canViewAnalytics } from "@/lib/rbac";
import { questionStats, MIN_SEEN, type QuestionStat } from "@/lib/question-stats";

const FLAG: Record<QuestionStat["flags"][number], { label: string; cls: string; hint: string }> = {
  hard:       { label: "Çox çətin", cls: "bg-red-100 text-red-700", hint: "70%+ səhv: sual aydın deyil, cavab açarı səhv ola bilər və ya mövzu keçilməyib" },
  trap:       { label: "Çaşdırıcı variant", cls: "bg-amber-100 text-amber-800", hint: "Səhv variant düzgündən çox seçilir: variantın mətnini yoxlayın" },
  easy:       { label: "Çox asan", cls: "bg-green-100 text-green-700", hint: "Demək olar hamı düzgün cavab verir: heç nəyi ölçmür" },
  unanswered: { label: "Çox boş buraxılır", cls: "bg-gray-200 text-gray-700", hint: "30%+ tələbə cavab vermir: vaxt çatmır və ya sual qarışıqdır" },
};

export default async function QuestionStatsPage({ searchParams }: { searchParams: Promise<{ exam?: string; only?: string }> }) {
  const session = await auth();
  if (!session || !canViewAnalytics(session.user.role)) redirect("/admin");
  const { exam = "", only = "" } = await searchParams;
  const isTeacher = session.user.role === "teacher";

  const examList = await db.select({ id: exams.id, title: exams.title }).from(exams)
    .where(and(eq(exams.kind, "classic"), isTeacher ? eq(exams.teacherId, session.user.id) : undefined))
    .orderBy(desc(exams.createdAt));

  const conds = [isNotNull(examAttempts.questionOrder)];
  if (exam) conds.push(eq(examAttempts.examId, exam));
  if (isTeacher) conds.push(eq(users.teacherId, session.user.id)); // a teacher: own students only
  const attempts = await db.select({ answers: examAttempts.answers, questionOrder: examAttempts.questionOrder, optionOrders: examAttempts.optionOrders })
    .from(examAttempts).leftJoin(users, eq(examAttempts.userId, users.id))
    .where(and(...conds)).orderBy(desc(examAttempts.completedAt)).limit(3000);

  const parsed = attempts.map((a) => ({
    answers: JSON.parse(a.answers || "{}"), questionOrder: JSON.parse(a.questionOrder || "[]") as number[],
    optionOrders: JSON.parse(a.optionOrders || "{}"),
  }));
  const ids = [...new Set(parsed.flatMap((a) => a.questionOrder))];
  const qRows = ids.length ? await db.select({ id: questions.id, text: questions.text, type: questions.type, points: questions.points,
    correctAnswers: questions.correctAnswers, options: questions.options, category: questions.category, difficulty: questions.difficulty })
    .from(questions).where(inArray(questions.id, ids)) : [];
  const qs = qRows.map((q) => ({ ...q, correctAnswers: JSON.parse(q.correctAnswers) as number[], options: JSON.parse(q.options) as string[] }));
  const qById = new Map(qs.map((q) => [q.id, q]));

  let stats = questionStats(qs, parsed).sort((a, b) => b.flags.length - a.flags.length || b.wrongPct - a.wrongPct);
  const flaggedCount = stats.filter((s) => s.flags.length).length;
  if (only === "flagged") stats = stats.filter((s) => s.flags.length);

  const DIFF: Record<string, string> = { easy: "asan", medium: "orta", hard: "çətin" };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">Sual analitikası</h1>
      <p className="text-gray-500 text-sm mt-1 mb-5">
        Hansı sualı neçə faiz səhv cavablandırırlar və hansı variant çaşdırır. {parsed.length} cəhd əsasında; işarələr ən azı {MIN_SEEN} cavabdan sonra çıxır.
      </p>

      <form className="flex flex-wrap gap-3 items-end mb-5">
        <label className="text-sm">
          <span className="block text-gray-600 mb-1">İmtahan</span>
          <select name="exam" defaultValue={exam} className="border border-gray-300 rounded-lg px-3 py-2 text-sm min-w-56">
            <option value="">Bütün imtahanlar</option>
            {examList.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700 pb-2">
          <input type="checkbox" name="only" value="flagged" defaultChecked={only === "flagged"} className="rounded" />
          Yalnız problemli suallar ({flaggedCount})
        </label>
        <button className="btn-primary py-2 px-4 text-sm">Göstər</button>
      </form>

      <div className="flex flex-wrap gap-2 mb-5 text-xs">
        {Object.values(FLAG).map((f) => <span key={f.label} title={f.hint} className={`px-2 py-0.5 rounded-full cursor-help ${f.cls}`}>{f.label}</span>)}
      </div>

      {stats.length === 0 ? (
        <div className="card text-center text-gray-500 py-10">Hələ bu seçim üzrə cavab yoxdur.</div>
      ) : (
        <div className="space-y-3">
          {stats.map((s) => {
            const q = qById.get(s.id)!;
            const answered = s.seen - s.unanswered;
            return (
              <div key={s.id} className="card">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-xs text-gray-400">#{s.id} · {q.category} · {DIFF[q.difficulty] ?? q.difficulty}</span>
                      {s.flags.map((f) => <span key={f} title={FLAG[f].hint} className={`text-xs px-2 py-0.5 rounded-full cursor-help ${FLAG[f].cls}`}>{FLAG[f].label}</span>)}
                    </div>
                    <p className="text-gray-900 text-sm whitespace-pre-wrap">{q.text}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-2xl font-bold ${s.wrongPct >= 70 ? "text-red-600" : s.wrongPct >= 40 ? "text-amber-600" : "text-green-600"}`}>{s.wrongPct}%</div>
                    <div className="text-xs text-gray-500">səhv / tam olmayan</div>
                    <div className="text-xs text-gray-400 mt-1">{s.seen} dəfə verilib · {s.correct} düzgün{s.partial ? ` · ${s.partial} qismən` : ""} · {s.unanswered} boş</div>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  {q.options.map((opt, i) => {
                    const isCorrect = q.correctAnswers.includes(i);
                    const isTrap = s.trap?.option === i;
                    const pct = answered ? Math.round((s.picks[i] / answered) * 100) : 0;
                    return (
                      <div key={i} className="text-sm">
                        <div className="flex justify-between gap-3">
                          <span className={isCorrect ? "text-green-700 font-medium" : isTrap ? "text-amber-700 font-medium" : "text-gray-700"}>
                            {isCorrect ? "✓ " : isTrap ? "⚠ " : ""}{opt}
                          </span>
                          <span className="text-gray-500 tabular-nums shrink-0">{s.picks[i]} · {pct}%</span>
                        </div>
                        <div className="h-1.5 bg-gray-100 rounded mt-0.5">
                          <div className={`h-1.5 rounded ${isCorrect ? "bg-green-500" : isTrap ? "bg-amber-500" : "bg-gray-300"}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 text-right">
                  <Link href={`/admin/questions?q=%23${s.id}`} className="text-xs text-blue-600 hover:text-blue-800">Sualı aç →</Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
