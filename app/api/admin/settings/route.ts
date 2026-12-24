import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { canAssignRoles } from "@/lib/rbac";
import { PERMISSIONS, ROLES, type PermissionMatrix } from "@/lib/permissions";
import { getPassPct, getPermissionMatrix, savePassPct, savePermissionMatrix } from "@/lib/settings";
import { logActivity } from "@/lib/activity";

const KEYS = PERMISSIONS.map((p) => p.key) as [string, ...string[]];
const schema = z.object({
  passPct: z.number().int().min(1).max(100).optional(),
  permissions: z.record(z.enum(ROLES), z.array(z.enum(KEYS))).optional(),
});

export async function GET() {
  const session = await auth();
  if (!session || !canAssignRoles(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ passPct: await getPassPct(), permissions: await getPermissionMatrix() });
}

// Only the admin changes the rules. The admin row is always everything.
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session || !canAssignRoles(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Məlumatlar düzgün deyil" }, { status: 400 });

  if (parsed.data.permissions) {
    const m: PermissionMatrix = { ...parsed.data.permissions, admin: PERMISSIONS.map((p) => p.key) };
    await savePermissionMatrix(m);
  }
  if (parsed.data.passPct !== undefined) await savePassPct(parsed.data.passPct);

  await logActivity({
    actorId: session.user.id, actorEmail: session.user.email, action: "settings.update",
    details: { passPct: parsed.data.passPct, permissions: parsed.data.permissions ? "changed" : undefined },
  }).catch(() => {});
  return NextResponse.json({ passPct: await getPassPct(), permissions: await getPermissionMatrix() });
}
