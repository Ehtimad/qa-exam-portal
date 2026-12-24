import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { questions, users } from "@/lib/schema";
import { asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import QuestionsClient from "./QuestionsClient";
import { canManageQuestions } from "@/lib/rbac";

export default async function AdminQuestionsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const session = await auth();
  if (!session || !canManageQuestions(session.user.role)) redirect("/admin");

  const isAdmin = session.user.role !== "teacher";

  // Soft-deleted questions stay in the database but are not listed
  const all = await db.select().from(questions).where(isNull(questions.deletedAt)).orderBy(asc(questions.lectureId), asc(questions.id));
  const parsed = all.map((q) => ({
    ...q,
    options: JSON.parse(q.options) as string[],
    correctAnswers: JSON.parse(q.correctAnswers) as number[],
    explanation: q.explanation ?? null,
  }));

  const teacherList = isAdmin
    ? await db.select({ id: users.id, name: users.name }).from(users)
        .where(eq(users.role, "teacher")).orderBy(asc(users.name))
    : [];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <QuestionsClient
        initialQuestions={parsed}
        isAdmin={isAdmin}
        teachers={teacherList.map((t) => ({ id: t.id, name: t.name ?? t.id }))}
        initialSearch={q}
      />
    </div>
  );
}
