import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { teacherForms, teacherFormAnswers, users } from "@/lib/schema";
import { eq, and } from "drizzle-orm";
import { canManageForms } from "@/lib/rbac";
import { initDatabase } from "@/lib/init-db";
import { idsColumn, parseIds } from "@/lib/targets";
import { announceSurvey } from "@/lib/surveys";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await initDatabase();
  const session = await auth();
  if (!session || !canManageForms(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const [form] = await db.select().from(teacherForms).where(eq(teacherForms.id, id)).limit(1);
  if (!form) return NextResponse.json({ error: "Sorğu tapılmadı" }, { status: 404 });

  const isAdmin = ["admin", "manager"].includes(session.user.role);
  if (!isAdmin && form.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const answers = await db
    .select({
      id:          teacherFormAnswers.id,
      studentId:   teacherFormAnswers.studentId,
      answers:     teacherFormAnswers.answers,
      submittedAt: teacherFormAnswers.submittedAt,
    })
    .from(teacherFormAnswers)
    .where(eq(teacherFormAnswers.formId, id));

  const studentIds = [...new Set(answers.map((a) => a.studentId))];
  const studentRows = studentIds.length > 0
    ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users)
    : [];
  const studentMap = Object.fromEntries(studentRows.map((u) => [u.id, u]));

  const enriched = answers.map((a) => ({
    ...a,
    student: studentMap[a.studentId] ?? { id: a.studentId, name: "Silinmiş", email: "" },
    answers: JSON.parse(a.answers),
  }));

  return NextResponse.json({ form: { ...form, questions: JSON.parse(form.questions), targetGroups: parseIds(form.targetGroups) }, answers: enriched });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || !canManageForms(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const [form] = await db.select().from(teacherForms).where(eq(teacherForms.id, id)).limit(1);
  if (!form) return NextResponse.json({ error: "Sorğu tapılmadı" }, { status: 404 });

  const isAdmin = ["admin", "manager"].includes(session.user.role);
  if (!isAdmin && form.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const updates: Partial<typeof form> = {};
  if (body.title !== undefined) {
    if (!String(body.title).trim()) return NextResponse.json({ error: "Başlıq tələb olunur" }, { status: 400 });
    updates.title = String(body.title).trim();
  }
  if (body.targetGroups !== undefined) updates.targetGroups = idsColumn(body.targetGroups);
  if (body.questions !== undefined && (!Array.isArray(body.questions) || body.questions.length === 0)) {
    return NextResponse.json({ error: "Ən az 1 sual tələb olunur" }, { status: 400 });
  }
  if (body.description !== undefined) updates.description = String(body.description ?? "").trim() || null;
  if (body.isActive !== undefined) updates.isActive = body.isActive;
  if (body.showResults !== undefined) updates.showResults = !!body.showResults;
  if (body.questions !== undefined) updates.questions = JSON.stringify(body.questions);

  await db.update(teacherForms).set(updates).where(eq(teacherForms.id, id));
  // turned on again, or sent to other groups: let those students know
  const groupsChanged = body.targetGroups !== undefined && updates.targetGroups !== form.targetGroups;
  if ((body.isActive === true && !form.isActive) || (groupsChanged && (updates.isActive ?? form.isActive))) {
    await announceSurvey(id).catch((e) => console.error("[survey announce]", e));
  }
  return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || !canManageForms(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const [form] = await db.select().from(teacherForms).where(eq(teacherForms.id, id)).limit(1);
  if (!form) return NextResponse.json({ error: "Sorğu tapılmadı" }, { status: 404 });

  const isAdmin = ["admin", "manager"].includes(session.user.role);
  if (!isAdmin && form.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.delete(teacherForms).where(eq(teacherForms.id, id));
  return NextResponse.json({ success: true });
}
