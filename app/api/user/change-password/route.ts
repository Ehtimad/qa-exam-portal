import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { newPassword } from "@/lib/password-rules";
import { auth, updateSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { logActivity } from "@/lib/activity";

const schema = z.object({ newPassword: newPassword });

// The user replaces the one-time password an admin gave them.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.impersonatedBy) return NextResponse.json({ error: "Admin görünüşündə şifrə dəyişmək olmaz" }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.find((i) => i.path.includes("password") || i.path.includes("newPassword"))?.message ?? "Şifrə ən az 8 simvol olmalıdır" }, { status: 400 });

  const [user] = await db.select({ password: users.password }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!user) return NextResponse.json({ error: "İstifadəçi tapılmadı" }, { status: 404 });
  if (user.password && await bcrypt.compare(parsed.data.newPassword, user.password)) {
    return NextResponse.json({ error: "Yeni şifrə admin verdiyi şifrədən fərqli olmalıdır" }, { status: 400 });
  }

  await db.update(users)
    .set({ password: await bcrypt.hash(parsed.data.newPassword, 12), mustChangePassword: false })
    .where(eq(users.id, session.user.id));
  await updateSession({}); // the sign-in token reads the flag again
  await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.password_changed", targetType: "user", targetId: session.user.id }).catch(() => {});
  return NextResponse.json({ success: true });
}
