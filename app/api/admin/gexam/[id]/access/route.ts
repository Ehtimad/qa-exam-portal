import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examAccess, users } from "@/lib/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getManagedExam } from "@/lib/graded-db";
import { logActivity } from "@/lib/activity";
import { z } from "zod";

const schema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(500),
  permission: z.enum(["view", "take", "none"]),
});

// Grant or revoke access. Without a row in exam_access the student cannot see the exam at all.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) return NextResponse.json({ error: status === 404 ? "Tapılmadı" : "Forbidden" }, { status });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Məlumat düzgün deyil" }, { status: 400 });
  const { userIds, permission } = parsed.data;

  // Teachers may only grant access to their own students.
  const isTeacher = session!.user.role === "teacher";
  const found = await db.select({ id: users.id }).from(users)
    .where(and(inArray(users.id, userIds), isNull(users.deletedAt), isTeacher ? eq(users.teacherId, session!.user.id) : undefined));
  const ids = found.map((u) => u.id);
  if (!ids.length) return NextResponse.json({ error: "İstifadəçi tapılmadı" }, { status: 404 });

  if (permission === "none") {
    await db.delete(examAccess).where(and(eq(examAccess.examId, id), inArray(examAccess.userId, ids)));
  } else {
    for (const uid of ids) {
      await db.insert(examAccess).values({ examId: id, userId: uid, permission, grantedBy: session!.user.id })
        .onConflictDoUpdate({ target: [examAccess.examId, examAccess.userId], set: { permission, grantedBy: session!.user.id } });
    }
  }
  await logActivity({ actorId: session!.user.id, actorEmail: session!.user.email, action: "exam.access", targetType: "exam", targetId: id, details: { permission, count: ids.length } });
  return NextResponse.json({ ok: true, updated: ids.length, skipped: userIds.length - ids.length });
}
