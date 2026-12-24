import { db } from "./db";
import { examAttempts, users } from "./schema";
import { eq } from "drizzle-orm";
import { canExportResults } from "./rbac";

type Sess = { user: { id: string; role: string; name?: string | null } };

// An exam attempt the session may download as PDF: the student's own attempt,
// any attempt for admin/manager/reporter, or one of a teacher's own students.
// Returns the attempt together with the student's name (not the viewer's).
export async function getAttemptForPdf(id: string, session: Sess) {
  const [row] = await db
    .select({ attempt: examAttempts, studentName: users.name, groupName: users.groupName, teacherId: users.teacherId })
    .from(examAttempts)
    .leftJoin(users, eq(examAttempts.userId, users.id))
    .where(eq(examAttempts.id, id))
    .limit(1);
  if (!row) return null;

  const isOwner = row.attempt.userId === session.user.id;
  const isStaffViewer = canExportResults(session.user.role);
  const isOwnTeacher = session.user.role === "teacher" && row.teacherId === session.user.id;
  if (!isOwner && !isStaffViewer && !isOwnTeacher) return null;

  return { attempt: row.attempt, studentName: row.studentName, groupName: row.groupName };
}
