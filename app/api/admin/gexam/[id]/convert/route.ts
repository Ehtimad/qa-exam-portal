import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { exams, examQuestions, examSessions } from "@/lib/schema";
import { and, eq, isNull } from "drizzle-orm";
import { canManageExams } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";

// Turn an empty classic exam into a graded one (open + code questions, per-student access).
// Allowed only while the exam has no bank questions and nobody has started it.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || !canManageExams(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;

  const [exam] = await db.select().from(exams).where(and(eq(exams.id, id), isNull(exams.deletedAt))).limit(1);
  if (!exam) return NextResponse.json({ error: "Tapılmadı" }, { status: 404 });
  if (session.user.role === "teacher" && exam.teacherId !== session.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (exam.kind === "graded") return NextResponse.json({ ok: true });

  const [q] = await db.select({ id: examQuestions.questionId }).from(examQuestions).where(eq(examQuestions.examId, id)).limit(1);
  if (q) return NextResponse.json({ error: "Bu imtahana artıq sual bazasından suallar əlavə olunub. Əvvəlcə onları çıxarın və ya yeni imtahan yaradın." }, { status: 409 });
  const [s] = await db.select({ id: examSessions.id }).from(examSessions).where(eq(examSessions.examId, id)).limit(1);
  if (s) return NextResponse.json({ error: "Bu imtahanı artıq tələbələr başlayıb, növünü dəyişmək olmaz." }, { status: 409 });

  // Graded exams are opened by per-student access, not by group; start inactive so nothing is visible by accident.
  await db.update(exams).set({ kind: "graded", groupId: null, isActive: false }).where(eq(exams.id, id));
  await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "exam.convert_graded", targetType: "exam", targetId: id, details: {} });
  return NextResponse.json({ ok: true });
}
