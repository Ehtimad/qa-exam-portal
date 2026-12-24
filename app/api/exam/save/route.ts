import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions } from "@/lib/schema";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { proctorSchema, parseProctor, mergeProctor } from "@/lib/proctor";

const schema = z.object({
  answers: z.record(z.string(), z.array(z.number())),
  tabSwitches: z.number().int().min(0).optional(),
  elapsedSeconds: z.number().int().min(0).optional(),
  proctor: proctorSchema.optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Yanlış format" }, { status: 400 });

  const [existing] = await db
    .select({ id: examSessions.id, proctor: examSessions.proctor, tabSwitches: examSessions.tabSwitches })
    .from(examSessions)
    .where(and(eq(examSessions.userId, session.user.id), eq(examSessions.status, "in_progress")))
    .limit(1);

  if (!existing) return NextResponse.json({ error: "Aktiv sessiya tapılmadı" }, { status: 404 });

  const updates: Record<string, unknown> = {
    answers: JSON.stringify(parsed.data.answers),
    lastActiveAt: new Date(),
  };
  if (parsed.data.tabSwitches !== undefined) {
    updates.tabSwitches = Math.max(existing.tabSwitches, parsed.data.tabSwitches);
  }
  if (parsed.data.elapsedSeconds !== undefined) {
    // never go back: a late or duplicate save must not give time back
    updates.elapsedSeconds = sql`GREATEST(${examSessions.elapsedSeconds}, ${parsed.data.elapsedSeconds})`;
  }

  if (parsed.data.proctor) {
    updates.proctor = JSON.stringify(mergeProctor(parseProctor(existing.proctor), parsed.data.proctor));
  }

  await db.update(examSessions).set(updates).where(eq(examSessions.id, existing.id));
  return NextResponse.json({ success: true });
}
