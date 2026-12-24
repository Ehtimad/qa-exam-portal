import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { materials } from "@/lib/schema";
import { getMe, seesAllGroups } from "@/lib/scope";
import { listHas } from "@/lib/targets";
import { and, eq, isNull, lte, or, gte } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

// GET /api/materials — materials visible to current user right now
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  // the group from the database (the sign-in token can be older than a group change)
  const me = await getMe(session.user.id);
  const groupId = me?.groupId ?? null;
  const allGroups = me ? seesAllGroups(me) : false;

  const rows = await db
    .select()
    .from(materials)
    .where(
      and(
        lte(materials.startDate, now),
        or(isNull(materials.endDate), gte(materials.endDate, now)),
        allGroups ? undefined : or(
          and(isNull(materials.groupId), isNull(materials.targetGroups)), // for everyone
          groupId ? eq(materials.groupId, groupId) : undefined,
          groupId ? listHas(materials.targetGroups, groupId) : undefined,
        )
      )
    )
    .orderBy(sql`${materials.createdAt} DESC`);

  return NextResponse.json(rows);
}
