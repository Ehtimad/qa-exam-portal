import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { advertisements } from "@/lib/schema";
import { and, eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMe } from "@/lib/scope";
import { parseIds } from "@/lib/targets";

// GET /api/advertisements — active ads for current user's role
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = session.user.role;

  const rows = await db
    .select()
    .from(advertisements)
    .where(
      and(
        eq(advertisements.isActive, true),
        or(eq(advertisements.targetRole, "all"), eq(advertisements.targetRole, role))
      )
    );

  // an ad sent to certain groups reaches only the students of those groups
  const groupId = role === "student" ? (await getMe(session.user.id))?.groupId ?? null : null;
  return NextResponse.json(rows.filter((r) => {
    const only = parseIds(r.targetGroups);
    if (only.length === 0) return true;
    return role === "student" && !!groupId && only.includes(groupId);
  }));
}
