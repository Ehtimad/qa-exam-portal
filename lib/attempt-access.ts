import { db } from "./db";
import { examAttempts, exams, users } from "./schema";
import { eq } from "drizzle-orm";
import { canExportResults } from "./rbac";
import { openReopen } from "./exam-finish";

type Sess = { user: { id: string; role: string; name?: string | null } };

// An exam attempt the session may download as PDF: the student's own attempt,
// any attempt for admin/manager/reporter, or one of a teacher's own students.
// Returns the attempt together with the student's name (not the viewer's).
export async function getAttemptForPdf(id: string, session: Sess) {
  const [row] = await db
    .select({ attempt: examAttempts, studentName: users.name, groupName: users.groupName, teacherId: users.teacherId, examTitle: exams.title })
    .from(examAttempts)
    .leftJoin(users, eq(examAttempts.userId, users.id))
    .leftJoin(exams, eq(examAttempts.examId, exams.id))
    .where(eq(examAttempts.id, id))
    .limit(1);
  if (!row) return null;

  const isOwner = row.attempt.userId === session.user.id;
  const isStaffViewer = canExportResults(session.user.role);
  const isOwnTeacher = session.user.role === "teacher" && row.teacherId === session.user.id;
  if (!isOwner && !isStaffViewer && !isOwnTeacher) return null;
  // the student's own result stays closed while the teacher has the exam reopened
  if (isOwner && !isStaffViewer && !isOwnTeacher && await openReopen(row.attempt.id)) return null;

  return {
    attempt: row.attempt, studentName: row.studentName, groupName: row.groupName,
    examTitle: row.examTitle,
    // the student sees what the result page shows them; staff sees everything
    viewer: (isOwner && !isStaffViewer && !isOwnTeacher ? "student" : "staff") as "student" | "staff",
  };
}
