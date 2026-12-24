import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { impersonationTokens, users } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { canManageUsers } from "@/lib/rbac";

// From a student view back to the admin's own account (no password needed:
// the session itself proves the admin opened it).
export async function POST() {
  const session = await auth();
  const adminId = session?.user?.impersonatedBy;
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [admin] = await db.select({ role: users.role, deletedAt: users.deletedAt }).from(users).where(eq(users.id, adminId)).limit(1);
  if (!admin || admin.deletedAt || !canManageUsers(admin.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const token = crypto.randomUUID();
  await db.insert(impersonationTokens).values({ token, adminId, targetUserId: adminId, expiresAt: new Date(Date.now() + 60 * 1000) });
  return NextResponse.json({ token });
}
