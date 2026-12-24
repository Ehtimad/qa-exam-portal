import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { teacherForms, teacherFormAnswers, users } from "@/lib/schema";
import { eq, and } from "drizzle-orm";
import { initDatabase } from "@/lib/init-db";
import { getMe } from "@/lib/scope";
import { parseIds } from "@/lib/targets";

/**
 * Active surveys this student sees: those sent to their group, and those sent to
 * no group in particular by their own teacher or by an admin / manager.
 */
async function visibleForms(me: { id: string; groupId: string | null; teacherId: string | null }) {
  const rows = await db.select({ form: teacherForms, authorRole: users.role })
    .from(teacherForms)
    .leftJoin(users, eq(teacherForms.teacherId, users.id))
    .where(eq(teacherForms.isActive, true));
  return rows.filter(({ form, authorRole }) => {
    const groups = parseIds(form.targetGroups);
    if (groups.length > 0) return !!me.groupId && groups.includes(me.groupId);
    return form.teacherId === me.teacherId || authorRole === "admin" || authorRole === "manager";
  }).map((r) => r.form);
}

export async function GET() {
  await initDatabase();
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const me = await getMe(session.user.id);
  if (!me) return NextResponse.json({ forms: [] });
  const forms = await visibleForms(me);
  const activeForms = forms;

  // Which ones has the student already answered?
  const answered = await db
    .select({ formId: teacherFormAnswers.formId })
    .from(teacherFormAnswers)
    .where(eq(teacherFormAnswers.studentId, session.user.id));

  const answeredIds = new Set(answered.map((a) => a.formId));

  const enriched = activeForms.map((f) => ({
    ...f,
    questions: JSON.parse(f.questions),
    answered: answeredIds.has(f.id),
  }));

  return NextResponse.json({ forms: enriched });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { formId, answers } = await req.json() as {
    formId: string;
    answers: Record<string, string | string[]>;
  };

  if (!formId || !answers) {
    return NextResponse.json({ error: "formId və answers tələb olunur" }, { status: 400 });
  }

  const [form] = await db.select().from(teacherForms).where(eq(teacherForms.id, formId)).limit(1);
  const me = await getMe(session.user.id);
  if (!form || !form.isActive || !me || !(await visibleForms(me)).some((f) => f.id === form.id)) {
    return NextResponse.json({ error: "Sorğu tapılmadı və ya aktiv deyil" }, { status: 404 });
  }

  // Prevent duplicate submission
  const [existing] = await db
    .select({ id: teacherFormAnswers.id })
    .from(teacherFormAnswers)
    .where(and(
      eq(teacherFormAnswers.formId, formId),
      eq(teacherFormAnswers.studentId, session.user.id)
    ))
    .limit(1);

  if (existing) {
    return NextResponse.json({ error: "Bu sorğuya artıq cavab vermişsiniz" }, { status: 409 });
  }

  await db.insert(teacherFormAnswers).values({
    formId,
    studentId: session.user.id,
    answers: JSON.stringify(answers),
  });

  return NextResponse.json({ success: true }, { status: 201 });
}
