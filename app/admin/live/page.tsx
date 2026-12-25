import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions, exams, users } from "@/lib/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { canManageExams } from "@/lib/rbac";
import { closeExpired, secondsLeft } from "@/lib/exam-finish";
import { parseProctor } from "@/lib/proctor";
import LiveClient, { type LiveRow } from "./LiveClient";

export const revalidate = 0;

export default async function LiveExamsPage() {
  const session = await auth();
  if (!session || !canManageExams(session.user.role)) redirect("/admin");
  await closeExpired();

  const isTeacher = session.user.role === "teacher";
  const rows = await db.select({
    id: examSessions.id, answers: examSessions.answers, questionOrder: examSessions.questionOrder,
    startedAt: examSessions.startedAt, lastActiveAt: examSessions.lastActiveAt, deadlineAt: examSessions.deadlineAt,
    leftAt: examSessions.leftAt, status: examSessions.status, proctor: examSessions.proctor, tabSwitches: examSessions.tabSwitches,
    reopen: examSessions.reopenAttemptId, startIp: examSessions.startIp,
    name: users.name, email: users.email, group: users.groupName, examTitle: exams.title,
  })
    .from(examSessions)
    .innerJoin(users, eq(examSessions.userId, users.id))
    .leftJoin(exams, eq(examSessions.examId, exams.id))
    .where(and(inArray(examSessions.status, ["in_progress", "abandoned"]), isTeacher ? eq(users.teacherId, session.user.id) : undefined))
    .orderBy(desc(examSessions.startedAt));

  const now = new Date();
  const list: LiveRow[] = rows.map((r) => {
    const order: number[] = JSON.parse(r.questionOrder);
    const a: Record<string, number[]> = JSON.parse(r.answers || "{}");
    // no save for over 2 minutes counts as away too (the browser may not have said goodbye)
    const quiet = now.getTime() - new Date(r.lastActiveAt).getTime() > 2 * 60 * 1000;
    return {
      id: r.id, name: r.name ?? "–", email: r.email, group: r.group, examTitle: r.examTitle ?? "İmtahan",
      answered: order.filter((id) => (a[String(id)]?.length ?? 0) > 0).length, total: order.length,
      startedAt: new Date(r.startedAt).toISOString(),
      secondsLeft: secondsLeft(r.deadlineAt, now),
      awaySince: r.leftAt ? new Date(r.leftAt).toISOString() : r.status === "abandoned" || quiet ? new Date(r.lastActiveAt).toISOString() : null,
      pageExits: parseProctor(r.proctor).pageExits, tabSwitches: r.tabSwitches,
      otherDevice: parseProctor(r.proctor).otherDevice,
      fullscreenExits: parseProctor(r.proctor).fullscreenExits, copyAttempts: parseProctor(r.proctor).copyAttempts,
      startIp: r.startIp,
      reopened: !!r.reopen,
    };
  });

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">Canlı imtahanlar</h1>
      <p className="text-sm text-gray-500 mt-1 mb-6">
        Hazırda imtahanda olan tələbələr. Səhifə hər 15 saniyədən bir özü yenilənir. Tələbə imtahan səhifəsini bağlayanda və ya
        «Sonra davam et» basanda «Çıxıb» görünür; vaxt dayanmır, vaxt bitəndə imtahan saxlanmış cavablarla özü bağlanır.
        «Dayandır» imtahanı o ana qədərki cavablarla dərhal bağlayır. Bağlanmış imtahanı nəticə səhifəsindən «Yenidən aç» ilə əlavə vaxtla açmaq olar.
      </p>
      <LiveClient rows={list} />
    </div>
  );
}
