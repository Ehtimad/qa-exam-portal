import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, groups, examSessions } from "@/lib/schema";
import { and, eq, inArray } from "drizzle-orm";
import { canManageUsers } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";
import { revalidatePath } from "next/cache";

const schema = z.object({ userIds: z.array(z.string().min(1)).min(1).max(1000), groupId: z.string().min(1).nullable() });

// Move several students to one group (null = no group) at once.
export async function POST(req: NextRequest) {
  const session = await auth();
  const isTeacher = session?.user.role === "teacher";
  if (!session || !(canManageUsers(session.user.role) || isTeacher)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Məlumatlar düzgün deyil" }, { status: 400 });
  const { userIds, groupId } = parsed.data;

  let groupName: string | null = null;
  if (groupId) {
    const [g] = await db.select({ name: groups.name }).from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!g) return NextResponse.json({ error: "Qrup tapılmadı" }, { status: 400 });
    groupName = g.name;
  }
  // students only; a teacher moves only their own
  const targets = await db.select({ id: users.id }).from(users).where(and(
    inArray(users.id, userIds), eq(users.role, "student"),
    isTeacher ? eq(users.teacherId, session.user.id) : undefined,
  ));
  const ids = targets.map((t) => t.id);
  if (ids.length === 0) return NextResponse.json({ error: "Seçilən tələbələr tapılmadı" }, { status: 400 });

  await db.update(users).set({ groupId, groupName }).where(inArray(users.id, ids));
  // an unfinished exam of the old group would show the wrong questions
  await db.delete(examSessions).where(and(inArray(examSessions.userId, ids), eq(examSessions.status, "in_progress")));
  await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.bulk_group", details: { count: ids.length, groupName } }).catch(() => {});
  revalidatePath("/admin/users");
  return NextResponse.json({ moved: ids.length, skipped: userIds.length - ids.length });
}
