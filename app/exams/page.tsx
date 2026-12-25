import { auth } from "@/lib/auth";
import { closeExpired } from "@/lib/exam-finish";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { exams, examAccess, examRuns } from "@/lib/schema";
import { and, eq, isNull } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function MyExamsPage() {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  await closeExpired({ userId: session.user.id });

  // Only exams this student was explicitly given access to.
  const rows = await db.select({
    id: exams.id, title: exams.title, isActive: exams.isActive, minutes: exams.timeLimitMinutes,
    permission: examAccess.permission,
  }).from(examAccess)
    .innerJoin(exams, eq(examAccess.examId, exams.id))
    .where(and(eq(examAccess.userId, session.user.id), eq(exams.kind, "graded"), isNull(exams.deletedAt)));

  const runs = await db.select({ examId: examRuns.examId, status: examRuns.status, publishedAt: examRuns.publishedAt })
    .from(examRuns).where(eq(examRuns.userId, session.user.id));
  const runBy = new Map(runs.map((r) => [r.examId, r]));

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <Link href="/dashboard" className="font-semibold text-gray-900">← Kabinet</Link>
          <span className="text-sm text-gray-500">{session.user.email}</span>
        </div>
      </nav>
      <div className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-6">İmtahanlarım</h1>
        {rows.length === 0 ? (
          <div className="card text-center text-sm text-gray-500 py-10">Sizə hələ heç bir imtahan təyin olunmayıb.</div>
        ) : (
          <div className="space-y-3">
            {rows.map((e) => {
              const r = runBy.get(e.id);
              const status = e.permission === "view" ? { t: "Yalnız baxış", c: "bg-indigo-50 text-indigo-700" }
                : r?.status === "in_progress" ? { t: "Davam edir", c: "bg-amber-100 text-amber-800" }
                : r ? { t: r.publishedAt ? "Nəticə hazırdır" : "Təhvil verilib", c: "bg-green-100 text-green-700" }
                : e.isActive ? { t: "Açıqdır", c: "bg-blue-100 text-blue-700" } : { t: "Hələ açılmayıb", c: "bg-gray-100 text-gray-600" };
              return (
                <Link key={e.id} href={`/exams/${e.id}`} className="card flex items-center justify-between hover:border-blue-300 transition-colors">
                  <div>
                    <div className="font-semibold text-gray-900">{e.title}</div>
                    <div className="text-xs text-gray-500 mt-1">{e.minutes ?? 90} dəqiqə</div>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${status.c}`}>{status.t}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
