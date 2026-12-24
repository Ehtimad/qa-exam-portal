import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { teacherForms, teacherFormAnswers, users } from "@/lib/schema";
import { eq, and } from "drizzle-orm";
import { initDatabase } from "@/lib/init-db";
import { getMe } from "@/lib/scope";
import { surveyResults, visibleForms } from "@/lib/surveys";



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
    .select({ formId: teacherFormAnswers.formId, answers: teacherFormAnswers.answers })
    .from(teacherFormAnswers)
    .where(eq(teacherFormAnswers.studentId, session.user.id));

  const mine = new Map(answered.map((a) => [a.formId, a.answers]));

  const enriched = await Promise.all(activeForms.map(async (f) => ({
    id: f.id,
    title: f.title,
    description: f.description,
    createdAt: f.createdAt,
    questions: JSON.parse(f.questions),
    answered: mine.has(f.id),
    myAnswers: mine.has(f.id) ? JSON.parse(mine.get(f.id) ?? "{}") : null,
    // the results, when the author chose to show them, after the student answered
    results: f.showResults && mine.has(f.id) ? await surveyResults(f) : null,
  })));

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

  // one answer per student: a second send replaces the first
  const [existing] = await db
    .select({ id: teacherFormAnswers.id })
    .from(teacherFormAnswers)
    .where(and(
      eq(teacherFormAnswers.formId, formId),
      eq(teacherFormAnswers.studentId, session.user.id)
    ))
    .limit(1);

  if (existing) {
    // the student changes their answer (allowed while the survey is active)
    await db.update(teacherFormAnswers)
      .set({ answers: JSON.stringify(answers), submittedAt: new Date() })
      .where(eq(teacherFormAnswers.id, existing.id));
    return NextResponse.json({ success: true, updated: true });
  }

  await db.insert(teacherFormAnswers).values({
    formId,
    studentId: session.user.id,
    answers: JSON.stringify(answers),
  });

  return NextResponse.json({ success: true }, { status: 201 });
}
