import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, groups } from "@/lib/schema";
import { eq, sql } from "drizzle-orm";
import { emailTaken, freeDeletedEmails } from "@/lib/free-email";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { newPassword, passwordIssue } from "@/lib/password-rules";
import { publicFormLimit, clientIp } from "@/lib/rate-limit";
import { verifyCaptcha, CAPTCHA_ERROR } from "@/lib/captcha";
import { mailConfigured, sendMail, confirmEmail } from "@/lib/mailer";
import { newToken, siteUrl, CONFIRM_HOURS } from "@/lib/tokens";

const ALLOWED_REGISTER_ROLES = ["student", "teacher"] as const;

const schema = z.object({
  name:      z.string().min(2).max(100),
  email:     z.string().email(),
  password:  newPassword,
  groupId:   z.string().nullable().optional(),
  teacherId: z.string().nullable().optional(),
  isStudent: z.boolean().optional().default(true),
  role:      z.enum(ALLOWED_REGISTER_ROLES).optional().default("student"),
});

export async function POST(req: NextRequest) {
  // per IP: 3 in 10 minutes; more than 3 in a minute shuts the IP out for an hour
  const limited = await publicFormLimit("register", clientIp(req.headers));
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  const body = await req.json().catch(() => null);
  if (!await verifyCaptcha(body?.captchaToken, clientIp(req.headers))) {
    return NextResponse.json({ error: CAPTCHA_ERROR }, { status: 400 });
  }
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: passwordIssue(parsed.error) ?? "Məlumatlar düzgün deyil" }, { status: 400 });
  }

  const { name, password, groupId, teacherId, isStudent, role } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();


  if (role === "student" && isStudent && !teacherId) {
    return NextResponse.json({ error: "Tələbə üçün müəllim seçimi məcburidir" }, { status: 400 });
  }

  if (await emailTaken(email)) {
    return NextResponse.json({ error: "Bu e-poçt artıq qeydiyyatdadır" }, { status: 409 });
  }
  // a deleted account with this address: it keeps its results, the address is freed
  await freeDeletedEmails([email]);

  let groupName: string | null = null;
  if (groupId) {
    const [group] = await db
      .select({ id: groups.id, name: groups.name })
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);
    if (!group) return NextResponse.json({ error: "Qrup tapılmadı" }, { status: 400 });
    groupName = group.name;
  } else if (role !== "teacher") {
    return NextResponse.json({ error: "Qrup seçin" }, { status: 400 });
  }

  // Validate teacher exists if provided
  if (teacherId) {
    const [teacher] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, teacherId))
      .limit(1);
    if (!teacher) {
      return NextResponse.json({ error: "Seçilən müəllim tapılmadı" }, { status: 400 });
    }
  }

  const hashed = await bcrypt.hash(password, 12);

  // Students and teachers require approval; "other" is auto-verified
  const requiresApproval = role === "student" || role === "teacher";
  const emailVerified = requiresApproval ? null : new Date();

  // with e-mail set up, the address is confirmed by a link before the first sign-in
  const confirm = mailConfigured() ? newToken() : null;
  const [created] = await db.insert(users).values({
    name,
    email,
    password: hashed,
    role,
    groupId: groupId ?? null,
    groupName,
    teacherId: teacherId ?? null,
    isStudent: role === "student" ? isStudent : false,
    emailVerified,
    emailConfirmHash: confirm?.hash ?? null,
    emailConfirmExpires: confirm ? new Date(Date.now() + CONFIRM_HOURS * 3600 * 1000) : null,
  }).returning({ id: users.id });

  let requiresConfirmation = false;
  if (confirm) {
    const url = `${siteUrl(req.nextUrl.origin)}/auth/confirm?token=${confirm.token}`;
    const msg = confirmEmail(name, url);
    try {
      await sendMail(email, msg.subject, msg.html, msg.text);
      requiresConfirmation = true;
    } catch (e) {
      // the mail did not go out: do not lock the account behind a link nobody got
      console.error("[register] confirmation mail failed", e);
      await db.update(users).set({ emailConfirmHash: null, emailConfirmExpires: null }).where(eq(users.id, created.id));
    }
  }

  return NextResponse.json({ success: true, requiresApproval, requiresConfirmation }, { status: 201 });
}
