import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifications, users } from "@/lib/schema";
import { canSendNotifications } from "@/lib/rbac";
import { pusher } from "@/lib/pusher";
import { eq, desc, and, inArray, isNull } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const session = await auth();
  if (!session?.user || !canSendNotifications(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const isTeacher = session.user.role === "teacher";

  if (isTeacher) {
    const teacherStudents = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.teacherId, session.user.id), eq(users.role, "student"), isNull(users.deletedAt)));
    const studentIds = teacherStudents.map((s) => s.id);
    if (studentIds.length === 0) return NextResponse.json([]);
    const rows = await db.select().from(notifications)
      .where(inArray(notifications.userId, studentIds))
      .orderBy(desc(notifications.createdAt)).limit(100);
    return NextResponse.json(rows);
  }

  const rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(100);
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !canSendNotifications(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { title, message, type } = body as { title?: string; message?: string; type?: string };
  if (!title || !message || !type) {
    return NextResponse.json({ error: "title, message, type required" }, { status: 400 });
  }
  // several groups or people at once (one notification each); the old single ids still work
  const list = (many: unknown, one: unknown) =>
    [...new Set([...(Array.isArray(many) ? many : []), one].filter((x): x is string => typeof x === "string" && x.length > 0))];
  const userIds = list(body.userIds, body.userId);
  const groupIds = list(body.groupIds, body.groupId);

  const isTeacher = session.user.role === "teacher";

  // Teachers can only send individual notifications to their own students
  if (isTeacher) {
    if (type !== "individual" || userIds.length === 0) {
      return NextResponse.json({ error: "Müəllimlər yalnız öz tələbələrinə bildiriş göndərə bilər" }, { status: 403 });
    }
    const mine = await db.select({ id: users.id }).from(users)
      .where(and(inArray(users.id, userIds), eq(users.role, "student"), eq(users.teacherId, session.user.id)));
    if (mine.length !== userIds.length) {
      return NextResponse.json({ error: "Yalnız öz tələbələrinizə göndərə bilərsiniz" }, { status: 403 });
    }
  }

  const rows: (typeof notifications.$inferSelect)[] = [];
  if (type === "individual" && userIds.length > 0) {
    for (const userId of userIds) {
      const [row] = await db.insert(notifications).values({ title, message, type, userId }).returning();
      rows.push(row);
      await pusher.trigger(`private-user-${userId}`, "notification", row);
    }
  } else if (type === "group" && groupIds.length > 0) {
    for (const groupId of groupIds) {
      const [row] = await db.insert(notifications).values({ title, message, type, groupId }).returning();
      rows.push(row);
      await pusher.trigger(`private-group-${groupId}`, "notification", row);
    }
  } else if (type === "all") {
    const [row] = await db.insert(notifications).values({ title, message, type }).returning();
    rows.push(row);
    await pusher.trigger("notifications", "broadcast", row);
  } else {
    return NextResponse.json({ error: "Qrup və ya istifadəçi seçin" }, { status: 400 });
  }

  await logActivity({
    actorId:    session.user.id,
    actorEmail: session.user.email,
    action:     "notification.send",
    targetType: "notification",
    targetId:   rows[0].id,
    details:    { type, title, count: rows.length },
  });

  return NextResponse.json({ sent: rows.length, rows });
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !canSendNotifications(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const [deleted] = await db.delete(notifications).where(eq(notifications.id, id)).returning();

  if (deleted) {
    await pusher.trigger("notifications", "notification-deleted", { id });
    if (deleted.userId) {
      await pusher.trigger(`private-user-${deleted.userId}`, "notification-deleted", { id });
    }
  }

  return NextResponse.json({ success: true });
}
