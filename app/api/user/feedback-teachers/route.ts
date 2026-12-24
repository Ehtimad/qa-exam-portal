import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getMe, feedbackTeacherScope } from "@/lib/scope";

// Teachers the signed-in student may rate: their own teacher, unless the admin allowed all.
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json([], { status: 401 });
  const me = await getMe(session.user.id);
  const scope = me ? feedbackTeacherScope(me) : [];
  if (scope && scope.length === 0) return NextResponse.json([]);
  const rows = await db.select({ id: users.id, name: users.name, email: users.email }).from(users)
    .where(and(eq(users.role, "teacher"), isNull(users.deletedAt), scope ? inArray(users.id, scope) : undefined))
    .orderBy(asc(users.name));
  return NextResponse.json(rows.filter((t) => t.name));
}
