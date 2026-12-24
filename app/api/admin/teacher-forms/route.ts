import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { teacherForms, teacherFormAnswers } from "@/lib/schema";
import { eq, desc } from "drizzle-orm";
import { canManageForms } from "@/lib/rbac";
import { initDatabase } from "@/lib/init-db";
import { idsColumn, parseIds } from "@/lib/targets";
import { announceSurvey } from "@/lib/surveys";

export async function GET() {
  await initDatabase();
  const session = await auth();
  if (!session || !canManageForms(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const isAdmin = ["admin", "manager"].includes(session.user.role);

  const forms = isAdmin
    ? await db.select().from(teacherForms).orderBy(desc(teacherForms.createdAt))
    : await db.select().from(teacherForms)
        .where(eq(teacherForms.teacherId, session.user.id))
        .orderBy(desc(teacherForms.createdAt));

  // Count answers per form
  const withCounts = await Promise.all(forms.map(async (f) => {
    const answers = await db
      .select({ id: teacherFormAnswers.id })
      .from(teacherFormAnswers)
      .where(eq(teacherFormAnswers.formId, f.id));
    // questions and target groups are stored as JSON text
    return { ...f, questions: JSON.parse(f.questions || "[]"), targetGroups: parseIds(f.targetGroups), answerCount: answers.length };
  }));

  return NextResponse.json({ forms: withCounts });
}

export async function POST(req: NextRequest) {
  await initDatabase();
  const session = await auth();
  if (!session || !canManageForms(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { title, description, questions, targetGroups, showResults } = await req.json() as {
    title: string;
    description?: string;
    targetGroups?: string[];
    showResults?: boolean;
    questions: { text: string; type: "single" | "multiple" | "open"; options?: string[] }[];
  };

  if (!title?.trim()) return NextResponse.json({ error: "Başlıq tələb olunur" }, { status: 400 });
  if (!questions?.length) return NextResponse.json({ error: "Ən az 1 sual tələb olunur" }, { status: 400 });

  const [form] = await db.insert(teacherForms).values({
    teacherId:   session.user.id,
    title:       title.trim(),
    description: description?.trim() || null,
    questions:   JSON.stringify(questions),
    targetGroups: idsColumn(targetGroups),
    showResults: !!showResults,
    isActive:    true,
  }).returning({ id: teacherForms.id });

  await announceSurvey(form.id).catch((e) => console.error("[survey announce]", e));
  return NextResponse.json({ success: true, id: form.id }, { status: 201 });
}
