import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, groups } from "@/lib/schema";
import { eq, isNull } from "drizzle-orm";
import { emailTaken, freeDeletedEmails } from "@/lib/free-email";
import { revalidatePath } from "next/cache";
import { canManageUsers, canApproveStudents } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { newPassword, passwordIssue } from "@/lib/password-rules";

const VALID_ROLES = ["student", "admin", "manager", "reporter", "worker", "teacher"] as const;

const createSchema = z.object({
  name:      z.string().min(2).max(100),
  email:     z.string().email(),
  password:  newPassword,
  role:      z.enum(VALID_ROLES).default("student"),
  groupId:   z.string().nullable().optional(),
  teacherId: z.string().nullable().optional(),
  isStudent: z.boolean().optional(),
});

async function requireAdmin() {
  const session = await auth();
  if (!session || !canManageUsers(session.user.role)) return null;
  return session;
}

async function requireApprover() {
  const session = await auth();
  if (!session || !canApproveStudents(session.user.role)) return null;
  return session;
}

async function requireUserManager() {
  const session = await auth();
  if (!session) return null;
  if (canManageUsers(session.user.role) || session.user.role === "teacher") return session;
  return null;
}

export async function GET() {
  if (!await requireAdmin()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const allUsers = await db
    .select({
      id:            users.id,
      name:          users.name,
      email:         users.email,
      role:          users.role,
      groupName:     users.groupName,
      groupId:       users.groupId,
      emailVerified: users.emailVerified,
      isBlocked:     users.isBlocked,
      isStudent:     users.isStudent,
      lastSeenAt:    users.lastSeenAt,
      createdAt:     users.createdAt,
    })
    .from(users)
    .where(isNull(users.deletedAt))
    .orderBy(users.createdAt);

  return NextResponse.json({ users: allUsers });
}

export async function POST(req: NextRequest) {
  const session = await requireUserManager();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const isTeacherActor = session.user.role === "teacher";
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: passwordIssue(parsed.error) ?? "Məlumatlar düzgün deyil" }, { status: 400 });

  let { name, email, password, role, groupId, teacherId, isStudent } = parsed.data;

  // Teachers can only create students
  if (isTeacherActor) role = "student";
  if (role === "admin" && session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin rolunu yalnız admin verə bilər" }, { status: 403 });
  }
  email = email.trim().toLowerCase();

  if (await emailTaken(email)) return NextResponse.json({ error: "Bu e-poçt artıq mövcuddur" }, { status: 409 });
  await freeDeletedEmails([email]); // a deleted account keeps its results, the address is freed

  let groupName: string | null = null;
  if (groupId) {
    const [group] = await db.select({ name: groups.name }).from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) return NextResponse.json({ error: "Qrup tapılmadı" }, { status: 400 });
    groupName = group.name;
  }

  const hash = await bcrypt.hash(password, 12);
  const isStaffRole = role !== "student";
  const emailVerified = new Date();
  const studentFlag = isStudent !== undefined ? isStudent : !isStaffRole;

  const [newUser] = await db.insert(users).values({
    name,
    email,
    password:      hash,
    mustChangePassword: true, // the admin's password is one-time
    role,
    groupId:       groupId ?? null,
    groupName,
    isStudent:     studentFlag,
    emailVerified,
    teacherId:     isTeacherActor ? session.user.id : (teacherId ?? null),
  }).returning({ id: users.id, email: users.email });

  await logActivity({
    actorId:    session.user.id,
    actorEmail: session.user.email,
    action:     "user.create",
    targetType: "user",
    targetId:   newUser.id,
    details:    { name, email, role },
  });

  revalidatePath("/admin/users");
  return NextResponse.json({ success: true, userId: newUser.id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  // Both admins and teachers can patch (verify/unverify/block/unblock)
  const session = await requireApprover();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const isAdmin = canManageUsers(session.user.role);
  const isTeacher = session.user.role === "teacher";

  const { userId, action } = await req.json();
  if (!userId || !action) return NextResponse.json({ error: "Yanlış məlumat" }, { status: 400 });

  const [target] = await db
    .select({ id: users.id, email: users.email, teacherId: users.teacherId, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!target) return NextResponse.json({ error: "İstifadəçi tapılmadı" }, { status: 404 });
  if (target.role === "admin" && session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Teachers can only act on their own students
  if (isTeacher && target.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Block/unblock restricted to admins
  if (!isAdmin && (action === "block" || action === "unblock")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  switch (action) {
    case "verify":
      await db.update(users).set({ emailVerified: new Date() }).where(eq(users.id, userId));
      await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.verify", targetType: "user", targetId: userId, details: { targetEmail: target.email } });
      break;
    case "unverify":
      await db.update(users).set({ emailVerified: null }).where(eq(users.id, userId));
      await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.unverify", targetType: "user", targetId: userId, details: { targetEmail: target.email } });
      break;
    case "block":
      await db.update(users).set({ isBlocked: true }).where(eq(users.id, userId));
      await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.block", targetType: "user", targetId: userId, details: { targetEmail: target.email } });
      break;
    case "unblock":
      await db.update(users).set({ isBlocked: false }).where(eq(users.id, userId));
      await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.unblock", targetType: "user", targetId: userId, details: { targetEmail: target.email } });
      break;
    default:
      return NextResponse.json({ error: "Yanlış əməliyyat" }, { status: 400 });
  }

  revalidatePath("/admin/users");
  return NextResponse.json({ success: true });
}
