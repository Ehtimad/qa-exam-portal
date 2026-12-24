import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examItems, examRuns, examSections, exams } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { getManagedExam } from "@/lib/graded-db";
import { itemsFromSeed, type SeedFile } from "@/lib/graded";
import { logActivity } from "@/lib/activity";

// Replace all questions of a graded exam from an exam JSON file (questions + key + rubric + model answers).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await params;
  const { exam, status } = await getManagedExam(id, session);
  if (!exam) return NextResponse.json({ error: status === 404 ? "Tapılmadı" : "Forbidden" }, { status });

  const seed = (await req.json().catch(() => null)) as SeedFile | null;
  if (!seed) return NextResponse.json({ error: "JSON oxunmadı" }, { status: 400 });
  const { items, sections, errors, warnings } = itemsFromSeed(seed);
  if (errors.length) return NextResponse.json({ error: "Faylda səhvlər var", errors, warnings }, { status: 400 });
  if (!items.length) return NextResponse.json({ error: "Faylda sual yoxdur" }, { status: 400 });

  const [started] = await db.select({ id: examRuns.id }).from(examRuns).where(eq(examRuns.examId, id)).limit(1);
  if (started) return NextResponse.json({ error: "Artıq başlamış tələbələr var. Sualları dəyişmək onların cavablarını pozar. Əvvəlcə cəhdləri silin." }, { status: 409 });

  await db.delete(examItems).where(eq(examItems.examId, id));
  await db.insert(examItems).values(items.map((it) => ({
    id: crypto.randomUUID(), examId: id, key: it.key, position: it.position, section: it.section, type: it.type,
    text: it.text, code: it.code, topic: it.topic, options: JSON.stringify(it.options), correct: JSON.stringify(it.correct),
    points: it.points, rubric: it.rubric ? JSON.stringify(it.rubric) : null, modelAnswer: it.modelAnswer,
  })));
  await db.insert(examSections).values({ examId: id, sections: JSON.stringify(sections) })
    .onConflictDoUpdate({ target: examSections.examId, set: { sections: JSON.stringify(sections) } });
  if (!exam.timeLimitMinutes && seed.durationMin) await db.update(exams).set({ timeLimitMinutes: Math.round(seed.durationMin) }).where(eq(exams.id, id));

  await logActivity({ actorId: session!.user.id, actorEmail: session!.user.email, action: "exam.import", targetType: "exam", targetId: id, details: { items: items.length } });
  return NextResponse.json({ ok: true, items: items.length, points: items.reduce((t, i) => t + i.points, 0), warnings });
}
