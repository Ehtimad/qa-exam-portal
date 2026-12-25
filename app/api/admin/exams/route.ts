import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { exams, examQuestions, groups } from "@/lib/schema";
import { applyExamCategories, applyExamTopics } from "@/lib/exam-categories";
import { asc, eq, isNull, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { idsColumn } from "@/lib/targets";
import { canManageExams } from "@/lib/rbac";

async function requireExamManager() {
  const s = await auth();
  return canManageExams(s?.user?.role ?? "") ? s : null;
}

const examSchema = z.object({
  title: z.string().min(2).max(200),
  groupId: z.string().nullable().optional(),
  timeLimitMinutes: z.number().int().min(1).nullable().optional(),
  questionCount: z.number().int().min(1).max(500).nullable().optional(),
  startsAt: z.string().datetime({ offset: true }).nullable().optional(),
  endsAt: z.string().datetime({ offset: true }).nullable().optional(),
  isActive: z.boolean().optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  balanceDifficulty: z.boolean().optional(),
  revealAnswers: z.enum(["submit", "end", "never"]).optional(),
  questionIds: z.array(z.number().int().positive()).optional(),
  addCategories: z.array(z.string().min(1).max(100)).max(50).optional(),
  removeCategories: z.array(z.string().min(1).max(100)).max(50).optional(),
  // "Category|lecture": one lecture of a category
  addTopics: z.array(z.string().min(3).max(110)).max(500).optional(),
  removeTopics: z.array(z.string().min(3).max(110)).max(500).optional(),
  kind: z.enum(["classic", "graded"]).optional(),
  targetUsers: z.array(z.string().min(1)).max(500).optional(),
  passPct: z.number().int().min(1).max(100).nullable().optional(),
});

export async function GET() {
  const session = await requireExamManager();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const isTeacher = session.user.role === "teacher";

  const allExams = await db.select({
    id:               exams.id,
    title:            exams.title,
    groupId:          exams.groupId,
    teacherId:        exams.teacherId,
    timeLimitMinutes: exams.timeLimitMinutes,
    drawCount:        exams.questionCount,
    startsAt:         exams.startsAt,
    endsAt:           exams.endsAt,
    targetUsers:      exams.targetUsers,
    passPct:          exams.passPct,
    isActive:         exams.isActive,
    shuffleQuestions: exams.shuffleQuestions,
    shuffleOptions:   exams.shuffleOptions,
    balanceDifficulty: exams.balanceDifficulty,
    revealAnswers: exams.revealAnswers,
    kind:             exams.kind,
    createdAt:        exams.createdAt,
    groupName:        groups.name,
  })
    .from(exams)
    .leftJoin(groups, eq(exams.groupId, groups.id))
    .where(
      isTeacher
        ? and(isNull(exams.deletedAt), eq(exams.teacherId, session.user.id))
        : isNull(exams.deletedAt)
    )
    .orderBy(asc(exams.createdAt));

  const eqRows = await db.select({ examId: examQuestions.examId }).from(examQuestions);
  const countMap: Record<string, number> = {};
  for (const r of eqRows) {
    countMap[r.examId] = (countMap[r.examId] ?? 0) + 1;
  }

  return NextResponse.json(allExams.map((e) => ({ ...e, questionCount: countMap[e.id] ?? 0 })));
}

export async function POST(req: NextRequest) {
  const session = await requireExamManager();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const parsed = examSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Məlumatlar düzgün deyil" }, { status: 400 });

  const { title, groupId, timeLimitMinutes, questionCount, startsAt, endsAt, isActive = false, shuffleQuestions = true, shuffleOptions = true, balanceDifficulty = false, revealAnswers = "end", questionIds = [], kind = "classic", addCategories = [], addTopics = [], targetUsers, passPct } = parsed.data;
  const isTeacher = session.user.role === "teacher";

  const [exam] = await db.insert(exams).values({
    id: crypto.randomUUID(),
    title,
    groupId: groupId ?? null,
    teacherId: isTeacher ? session.user.id : null,
    timeLimitMinutes: timeLimitMinutes ?? null,
    questionCount: questionCount ?? null,
    startsAt: startsAt ? new Date(startsAt) : null,
    targetUsers: idsColumn(targetUsers),
    passPct: passPct ?? 70,
    endsAt: endsAt ? new Date(endsAt) : null,
    isActive,
    shuffleQuestions,
    shuffleOptions,
    balanceDifficulty,
    revealAnswers,
    kind,
  }).returning();

  if (questionIds.length > 0) {
    await db.insert(examQuestions).values(questionIds.map((qId) => ({ examId: exam.id, questionId: qId })));
  }
  if (kind === "classic" && addCategories.length > 0) {
    await applyExamCategories(exam.id, addCategories, [], isTeacher ? session.user.id : null);
  }
  if (kind === "classic" && addTopics.length > 0) {
    await applyExamTopics(exam.id, addTopics, [], isTeacher ? session.user.id : null);
  }

  revalidatePath("/admin/exams");
  return NextResponse.json(exam, { status: 201 });
}
