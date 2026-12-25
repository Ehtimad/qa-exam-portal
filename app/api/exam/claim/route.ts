import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { examSessions } from "@/lib/schema";
import { and, eq } from "drizzle-orm";
import { bindDevice, deviceOf, ipOf, noteOtherDevice, OTHER_DEVICE_ERROR, setDeviceCookie } from "@/lib/exam-device";

// Called when the exam page opens: binds the running exam to this device, or refuses
// a second device.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const device = deviceOf(req) ?? randomUUID();
  const [run] = await db.select({ id: examSessions.id, deviceId: examSessions.deviceId }).from(examSessions)
    .where(and(eq(examSessions.userId, session.user.id), eq(examSessions.status, "in_progress"))).limit(1);

  let res: NextResponse;
  if (!run) res = NextResponse.json({ ok: true, none: true });
  else {
    const bound = await bindDevice(run, device, ipOf(req));
    if (bound === device) res = NextResponse.json({ ok: true });
    else {
      await noteOtherDevice(run.id, { id: session.user.id, email: session.user.email }, ipOf(req));
      res = NextResponse.json({ error: OTHER_DEVICE_ERROR, otherDevice: true }, { status: 423 });
    }
  }
  setDeviceCookie(res, device);
  return res;
}
