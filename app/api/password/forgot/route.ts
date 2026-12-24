import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { eq, sql, isNull, and } from "drizzle-orm";
import { publicFormLimit, clientIp } from "@/lib/rate-limit";
import { verifyCaptcha, CAPTCHA_ERROR } from "@/lib/captcha";
import { mailConfigured, sendMail, resetEmail } from "@/lib/mailer";
import { newToken, siteUrl } from "@/lib/tokens";

// "Forgot password": a one-hour link by e-mail. The answer never tells whether the address exists.
export async function POST(req: NextRequest) {
  const limited = await publicFormLimit("forgot", clientIp(req.headers));
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });
  if (!mailConfigured()) {
    return NextResponse.json({ error: "E-poçt xidməti qoşulmayıb. Şifrəni sıfırlamaq üçün adminə və ya müəlliminizə müraciət edin." }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  if (!await verifyCaptcha(body?.captchaToken, clientIp(req.headers))) {
    return NextResponse.json({ error: CAPTCHA_ERROR }, { status: 400 });
  }
  const email = String(body?.email ?? "").trim().toLowerCase();
  const done = NextResponse.json({ ok: true, message: "Bu e-poçt qeydiyyatdadırsa, şifrəni sıfırlamaq üçün link göndərildi. Poçtunuzu (və «Spam» qovluğunu) yoxlayın." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return done;

  const [u] = await db.select({ id: users.id, name: users.name, email: users.email, blocked: users.isBlocked }).from(users)
    .where(and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt))).limit(1);
  if (!u || u.blocked) return done;

  const t = newToken();
  await db.update(users).set({ resetHash: t.hash, resetExpires: new Date(Date.now() + 3600 * 1000) }).where(eq(users.id, u.id));
  const msg = resetEmail(u.name ?? "", `${siteUrl(req.nextUrl.origin)}/auth/reset?token=${t.token}`);
  await sendMail(u.email, msg.subject, msg.html, msg.text).catch((e) => console.error("[forgot] mail failed", e));
  return done;
}
