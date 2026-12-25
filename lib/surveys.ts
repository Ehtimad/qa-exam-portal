import { db } from "./db";
import { notifications, teacherFormAnswers, teacherForms, users } from "./schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { parseIds } from "./targets";
import { pusher } from "./pusher";

type Form = typeof teacherForms.$inferSelect;
type Me = { id: string; groupId: string | null; teacherId: string | null };

function reaches(form: Form, authorRole: string | null, me: Me): boolean {
  const groups = parseIds(form.targetGroups);
  if (groups.length > 0) return !!me.groupId && groups.includes(me.groupId);
  return form.teacherId === me.teacherId || authorRole === "admin" || authorRole === "manager";
}

/**
 * Active surveys this student sees: those sent to their group, and those sent to
 * no group in particular by their own teacher or by an admin / manager.
 */
export async function visibleForms(me: Me): Promise<Form[]> {
  const rows = await db.select({ form: teacherForms, authorRole: users.role })
    .from(teacherForms)
    .leftJoin(users, eq(teacherForms.teacherId, users.id))
    .where(eq(teacherForms.isActive, true));
  return rows.filter((r) => reaches(r.form, r.authorRole, me)).map((r) => r.form);
}

/** How many visible surveys the student has not answered yet. */
export async function pendingSurveyCount(userId: string): Promise<number> {
  try {
    const [me] = await db.select({ id: users.id, groupId: users.groupId, teacherId: users.teacherId })
      .from(users).where(eq(users.id, userId)).limit(1);
    if (!me) return 0;
    const forms = await visibleForms(me);
    if (forms.length === 0) return 0;
    const done = await db.select({ formId: teacherFormAnswers.formId }).from(teacherFormAnswers)
      .where(and(eq(teacherFormAnswers.studentId, userId), inArray(teacherFormAnswers.formId, forms.map((f) => f.id))));
    return forms.length - new Set(done.map((d) => d.formId)).size;
  } catch {
    return 0;
  }
}

/** Tell the students a survey reaches that it is waiting for them (🔔). */
export async function announceSurvey(formId: string) {
  const [row] = await db.select({ form: teacherForms, authorRole: users.role })
    .from(teacherForms).leftJoin(users, eq(teacherForms.teacherId, users.id))
    .where(eq(teacherForms.id, formId)).limit(1);
  if (!row || !row.form.isActive) return;
  const title = "Yeni sorğu";
  const message = `«${row.form.title}» sorğusu sizi gözləyir. Kabinet → Sorğular`;
  const groups = parseIds(row.form.targetGroups);
  if (groups.length > 0) {
    for (const groupId of groups) {
      const [n] = await db.insert(notifications).values({ title, message, type: "group", groupId }).returning();
      await pusher.trigger(`private-group-${groupId}`, "notification", n);
    }
    return;
  }
  const students = await db.select({ id: users.id, groupId: users.groupId, teacherId: users.teacherId })
    .from(users).where(and(eq(users.role, "student"), isNull(users.deletedAt)));
  for (const s of students.filter((s) => reaches(row.form, row.authorRole, s))) {
    const [n] = await db.insert(notifications).values({ title, message, type: "individual", userId: s.id }).returning();
    await pusher.trigger(`private-user-${s.id}`, "notification", n);
  }
}

export interface QuestionResult {
  text: string;
  type: "single" | "multiple" | "open";
  /** choice questions: how many picked each option */
  counts?: { option: string; count: number }[];
  /** open questions: the answers, without names */
  texts?: string[];
}

/** Everyone's answers summed up per question (no names). */
export async function surveyResults(form: Form): Promise<{ total: number; questions: QuestionResult[] }> {
  const questions = JSON.parse(form.questions || "[]") as { text: string; type: QuestionResult["type"]; options?: string[] }[];
  const rows = await db.select({ answers: teacherFormAnswers.answers }).from(teacherFormAnswers)
    .where(eq(teacherFormAnswers.formId, form.id));
  const all = rows.map((r) => { try { return JSON.parse(r.answers) as Record<string, string | string[]>; } catch { return {}; } });
  return {
    total: all.length,
    questions: questions.map((q, i) => {
      const picked = all.map((a) => a[i]).filter((v) => v !== undefined && v !== "");
      if (q.type === "open") return { text: q.text, type: q.type, texts: picked.map(String).filter((t) => t.trim()) };
      const flat = picked.flatMap((v) => (Array.isArray(v) ? v : [v]));
      return { text: q.text, type: q.type, counts: (q.options ?? []).map((o) => ({ option: o, count: flat.filter((x) => x === o).length })) };
    }),
  };
}
