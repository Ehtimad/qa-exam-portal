import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { examAccess, examRuns, users } from "@/lib/schema";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getManagedExam, loadItems, loadSections, finalizeExpired } from "@/lib/graded-db";
import { scoreRun, rubricScore, stuffingSuspect, levelOf, round2, safeHtml, type Answers } from "@/lib/graded";
import { mergeEvents, EVENT_LABELS } from "@/lib/graded-events";
import { mailConfigured } from "@/lib/mailer";
import GradedAdminClient from "./GradedAdminClient";

export const dynamic = "force-dynamic";

export default async function GradedExamAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) redirect(status === 404 ? "/admin/exams" : "/admin");

  await finalizeExpired(id);
  const items = await loadItems(id);
  const sections = await loadSections(id);
  const isTeacher = session!.user.role === "teacher";

  const students = await db.select({ id: users.id, name: users.name, email: users.email, groupName: users.groupName })
    .from(users)
    .where(and(eq(users.role, "student"), isNull(users.deletedAt), isTeacher ? eq(users.teacherId, session!.user.id) : undefined))
    .orderBy(asc(users.name));
  const access = await db.select({ userId: examAccess.userId, permission: examAccess.permission }).from(examAccess).where(eq(examAccess.examId, id));
  const accessBy = Object.fromEntries(access.map((a) => [a.userId, a.permission]));

  const runRows = await db.select({ run: examRuns, email: users.email, name: users.name }).from(examRuns)
    .innerJoin(users, eq(examRuns.userId, users.id)).where(eq(examRuns.examId, id));

  const runs = runRows.map(({ run, email, name }) => {
    const answers: Answers = JSON.parse(run.answers);
    const manual: Record<string, number> = JSON.parse(run.manualScores);
    const sc = scoreRun(items, answers, manual);
    const pct = sc.max ? round2((sc.total / sc.max) * 100) : 0;
    const criteria: Record<string, { label: string; weight: number; matched: boolean }[]> = {};
    const stuffing: Record<string, string> = {};
    for (const it of items) if (it.type === "text" || it.type === "code") {
      const a = answers[it.id];
      criteria[it.id] = rubricScore(typeof a === "string" ? a : "", it.rubric, it.points).results;
      const why = it.type === "text" && typeof a === "string" ? stuffingSuspect(a, it.rubric) : null;
      if (why) stuffing[it.id] = why;
    }
    const ev = mergeEvents(run.events, {});
    return {
      id: run.id, userId: run.userId, email, name: name ?? email, status: run.status,
      startedAt: run.startedAt.toISOString(), submittedAt: run.submittedAt?.toISOString() ?? null,
      deadlineAt: run.deadlineAt.toISOString(),
      answers, manual, perItem: sc.perItem, bySection: sc.bySection, total: sc.total, max: sc.max, pct,
      level: levelOf(pct), needsReview: sc.needsReview, criteria, stuffing,
      events: Object.entries(EVENT_LABELS).map(([k, label]) => ({ key: k, label, value: (ev as Record<string, number>)[k] ?? 0 })),
      comment: run.comment ?? "", publishedAt: run.publishedAt?.toISOString() ?? null, emailedAt: run.emailedAt?.toISOString() ?? null,
    };
  });

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Link href="/admin/exams" className="text-sm text-gray-600 hover:text-gray-900">← İmtahanlar</Link>
        <h1 className="text-xl font-bold text-gray-900">{exam.title}</h1>
        <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${exam.isActive ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>
          {exam.isActive ? "Aktiv (icazəlilər başlaya bilər)" : "Deaktiv"}
        </span>
        <span className="text-xs text-gray-500">{exam.timeLimitMinutes ?? 90} dəq · {items.length} sual · {items.reduce((t, i) => t + i.points, 0)} bal</span>
      </div>
      <GradedAdminClient
        examId={id}
        isActive={exam.isActive}
        mailReady={mailConfigured()}
        sections={sections}
        items={items.map((i) => ({ ...i, html: safeHtml(i.text) }))}
        students={students.map((s) => ({ ...s, name: s.name ?? s.email, permission: (accessBy[s.id] as "view" | "take" | undefined) ?? null, hasRun: runs.some((r) => r.userId === s.id) }))}
        runs={runs}
      />
    </div>
  );
}
