import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { newPassword } from "@/lib/password-rules";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { and, eq, gt } from "drizzle-orm";
import { hashToken } from "@/lib/tokens";
import { resetLoginRateLimit } from "@/lib/rate-limit";
import { logActivity } from "@/lib/activity";

const schema = z.object({ token: z.string().min(20).max(200), password: newPassword });

// The new password from the e-mailed link. The link works once and for an hour.
export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.find((i) => i.path.includes("password") || i.path.includes("newPassword"))?.message ?? "Şifrə ən az 8 simvol olmalıdır" }, { status: 400 });

  const [u] = await db.select({ id: users.id, email: users.email, password: users.password }).from(users)
    .where(and(eq(users.resetHash, hashToken(parsed.data.token)), gt(users.resetExpires, new Date()))).limit(1);
  if (!u) return NextResponse.json({ error: "Link etibarsızdır və ya vaxtı keçib. Yenisini istəyin." }, { status: 400 });
  if (u.password && await bcrypt.compare(parsed.data.password, u.password)) {
    return NextResponse.json({ error: "Yeni şifrə köhnəsi ilə eyni olmamalıdır" }, { status: 400 });
  }

  await db.update(users).set({
    password: await bcrypt.hash(parsed.data.password, 12),
    resetHash: null, resetExpires: null,
    mustChangePassword: false,
    // the link came to this mailbox: the address is confirmed too
    emailConfirmHash: null, emailConfirmExpires: null,
  }).where(eq(users.id, u.id));
  await resetLoginRateLimit(`loginmail:${u.email.toLowerCase()}`).catch(() => {});
  await logActivity({ actorId: u.id, actorEmail: u.email, action: "user.password_reset" }).catch(() => {});
  return NextResponse.json({ ok: true });
}
