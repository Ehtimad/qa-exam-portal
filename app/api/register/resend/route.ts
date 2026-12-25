import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { eq, sql, isNull, and, isNotNull } from "drizzle-orm";
import { publicFormLimit, clientIp } from "@/lib/rate-limit";
import { mailConfigured, sendMail, confirmEmail } from "@/lib/mailer";
import { newToken, siteUrl, CONFIRM_HOURS } from "@/lib/tokens";

// A new confirmation link. The answer is the same whether the address exists or not.
export async function POST(req: NextRequest) {
  const limited = await publicFormLimit("resend", clientIp(req.headers));
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });
  if (!mailConfigured()) return NextResponse.json({ error: "E-poçt xidməti qoşulmayıb" }, { status: 503 });

  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const done = NextResponse.json({ ok: true, message: "Bu e-poçt təsdiq gözləyirsə, yeni link göndərildi." });
  if (!email) return done;

  const [u] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users)
    .where(and(sql`lower(${users.email}) = ${email}`, isNotNull(users.emailConfirmHash), isNull(users.deletedAt))).limit(1);
  if (!u) return done;

  const t = newToken();
  await db.update(users).set({ emailConfirmHash: t.hash, emailConfirmExpires: new Date(Date.now() + CONFIRM_HOURS * 3600 * 1000) }).where(eq(users.id, u.id));
  const msg = confirmEmail(u.name ?? "", `${siteUrl(req.nextUrl.origin)}/auth/confirm?token=${t.token}`);
  await sendMail(u.email, msg.subject, msg.html, msg.text).catch((e) => console.error("[resend] mail failed", e));
  return done;
}
