import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { exams, examQuestions, examItems, groups, users } from "@/lib/schema";
import { parseIds } from "@/lib/targets";
import { and, asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import ExamsClient from "./ExamsClient";
import { canManageExams } from "@/lib/rbac";
import { categoryTotals, examCategoryCounts, examTopicCounts } from "@/lib/exam-categories";

export default async function AdminExamsPage() {
  const session = await auth();
  if (!session || !canManageExams(session.user.role)) redirect("/admin");

  const allExams = await db.select({
    id: exams.id,
    title: exams.title,
    groupId: exams.groupId,
    timeLimitMinutes: exams.timeLimitMinutes,
    drawCount: exams.questionCount,
    startsAt: exams.startsAt,
    endsAt: exams.endsAt,
    targetUsers: exams.targetUsers,
    passPct: exams.passPct,
    isActive: exams.isActive,
    shuffleQuestions: exams.shuffleQuestions,
    shuffleOptions: exams.shuffleOptions,
    balanceDifficulty: exams.balanceDifficulty,
    revealAnswers: exams.revealAnswers,
    kind: exams.kind,
    createdAt: exams.createdAt,
    groupName: groups.name,
  })
    .from(exams)
    .leftJoin(groups, eq(exams.groupId, groups.id))
    // deleted exams are only marked (deleted_at), so hide them here as the API does
    .where(session.user.role === "teacher"
      ? and(isNull(exams.deletedAt), eq(exams.teacherId, session.user.id))
      : isNull(exams.deletedAt))
    .orderBy(asc(exams.createdAt));

  const eqRows = await db.select({ examId: examQuestions.examId }).from(examQuestions);
  const countMap: Record<string, number> = {};
  for (const r of eqRows) {
    countMap[r.examId] = (countMap[r.examId] ?? 0) + 1;
  }

  // graded exams keep their own questions in exam_items
  const itemRows = await db.select({ examId: examItems.examId }).from(examItems);
  const itemCount: Record<string, number> = {};
  for (const r of itemRows) itemCount[r.examId] = (itemCount[r.examId] ?? 0) + 1;

  const allGroups = await db.select().from(groups).orderBy(asc(groups.name));

  const isTeacher = session.user.role === "teacher";
  const [categories, catCounts, topicCounts] = await Promise.all([
    categoryTotals(isTeacher ? session.user.id : null),
    examCategoryCounts(allExams.map((e) => e.id)),
    examTopicCounts(allExams.map((e) => e.id)),
  ]);

  // students an exam can be sent to (a teacher: their own students)
  const students = await db.select({ id: users.id, name: users.name, email: users.email, groupId: users.groupId })
    .from(users)
    .where(and(eq(users.role, "student"), isNull(users.deletedAt), isTeacher ? eq(users.teacherId, session.user.id) : undefined))
    .orderBy(asc(users.name));

  const examsWithCount = allExams.map((e) => ({
    ...e,
    targetUsers: parseIds(e.targetUsers),
    questionCount: e.kind === "graded" ? (itemCount[e.id] ?? 0) : (countMap[e.id] ?? 0),
    categoryCounts: catCounts[e.id] ?? {},
    topicCounts: topicCounts[e.id] ?? {},
  }));

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <ExamsClient initialExams={examsWithCount} groups={allGroups} categories={categories} students={students} />
    </div>
  );
}
