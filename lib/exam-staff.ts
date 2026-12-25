// Who on the staff may stop or reopen a student's exam.
import { db } from "./db";
import { users } from "./schema";
import { eq } from "drizzle-orm";
import { canManageExams } from "./rbac";

type Sess = { user: { id: string; role: string } };

/** An exam manager; a teacher only for their own students. */
export async function canControlStudent(session: Sess, studentId: string): Promise<boolean> {
  if (!canManageExams(session.user.role)) return false;
  if (session.user.role !== "teacher") return true;
  const [u] = await db.select({ teacherId: users.teacherId }).from(users).where(eq(users.id, studentId)).limit(1);
  return u?.teacherId === session.user.id;
}
