import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { questions } from "@/lib/schema";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { canManageQuestions } from "@/lib/rbac";

// Set one category on many questions. Teachers may change only their own questions.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session || !canManageQuestions(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { questionIds, category } = await req.json() as { questionIds?: unknown; category?: unknown };
  const ids = Array.isArray(questionIds) ? questionIds.filter((x): x is number => Number.isInteger(x)) : [];
  const cat = typeof category === "string" ? category.trim().slice(0, 60) : "";
  if (!ids.length || !cat) {
    return NextResponse.json({ error: "questionIds və category tələb olunur" }, { status: 400 });
  }

  const where = session.user.role === "teacher"
    ? and(inArray(questions.id, ids), eq(questions.teacherId, session.user.id))
    : inArray(questions.id, ids);
  const updated = await db.update(questions).set({ category: cat }).where(where).returning({ id: questions.id });

  revalidatePath("/admin/questions");
  return NextResponse.json({ updated: updated.length });
}
