import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { and, eq, asc, isNull } from "drizzle-orm";

export async function GET() {
  const teachers = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.role, "teacher"), isNull(users.deletedAt)))
    .orderBy(asc(users.name));

  return NextResponse.json(
    teachers.filter((t) => t.name)
  );
}
