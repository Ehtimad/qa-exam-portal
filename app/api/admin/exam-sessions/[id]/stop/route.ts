import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { finishSession } from "@/lib/exam-finish";
import { canControlStudent } from "@/lib/exam-staff";
import { revalidatePath } from "next/cache";

// Stop a running exam: it is handed in with the answers saved so far.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const [s] = await db.select({ userId: examSessions.userId }).from(examSessions).where(eq(examSessions.id, id)).limit(1);
  if (!s || !(await canControlStudent(session, s.userId))) return NextResponse.json({ error: "Tapılmadı" }, { status: 404 });

  const done = await finishSession(id, { closedBy: "staff", actor: { id: session.user.id, email: session.user.email } });
  if (!done) return NextResponse.json({ error: "İmtahan artıq bağlanıb" }, { status: 409 });
  revalidatePath("/admin/live");
  revalidatePath("/admin/results");
  return NextResponse.json(done);
}
