import { db } from "./db";
import { messages, users } from "./schema";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import { can } from "./rbac";

// What a student may reach outside the staff panel. By default a student sees
// only their own group, their own teacher and the admins; the admin can widen
// this on the «Rollar» page.

type Me = { id: string; role: string; groupId: string | null; teacherId: string | null };

export async function getMe(id: string): Promise<Me | null> {
  const [u] = await db.select({ id: users.id, role: users.role, groupId: users.groupId, teacherId: users.teacherId })
    .from(users).where(eq(users.id, id)).limit(1);
  return u ?? null;
}

/** Users this person may message; null = anyone. */
export async function messageContactIds(me: Me): Promise<Set<string> | null> {
  if (me.role !== "student" || can(me.role, "student.message_any")) return null;
  const ids = new Set<string>();
  const people = await db.select({ id: users.id }).from(users).where(and(
    ne(users.id, me.id), isNull(users.deletedAt),
    or(
      eq(users.role, "admin"),
      me.teacherId ? eq(users.id, me.teacherId) : undefined,
      me.groupId ? and(eq(users.role, "student"), eq(users.groupId, me.groupId)) : undefined,
    ),
  ));
  for (const p of people) ids.add(p.id);
  // anyone who already wrote to them can still get an answer
  const talked = await db.select({ a: messages.senderId, b: messages.receiverId }).from(messages)
    .where(or(eq(messages.senderId, me.id), eq(messages.receiverId, me.id)));
  for (const t of talked) { ids.add(t.a); ids.add(t.b); }
  ids.delete(me.id);
  return ids;
}

/** Teachers this person may give feedback to; null = any teacher. */
export function feedbackTeacherScope(me: Me): string[] | null {
  if (me.role !== "student" || can(me.role, "student.feedback_any")) return null;
  return me.teacherId ? [me.teacherId] : [];
}

/** Whether a student sees every group's materials (otherwise own group + common ones). */
export function seesAllGroups(me: Me): boolean {
  return me.role !== "student" || can(me.role, "student.materials_all");
}
