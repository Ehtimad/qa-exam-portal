import type { NextRequest, NextResponse } from "next/server";
import { db } from "./db";
import { examSessions } from "./schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { logActivity } from "./activity";

// One exam run belongs to the device it was opened on: a friend on a second phone or
// computer cannot open the same account's exam and answer for the student. The device
// is a random id in an httpOnly cookie; the teacher can stop and reopen to move a student.

export const DEVICE_COOKIE = "exam_device";

export const deviceOf = (req: NextRequest) => req.cookies.get(DEVICE_COOKIE)?.value ?? null;
export const ipOf = (req: NextRequest) =>
  (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || null;

export function setDeviceCookie(res: NextResponse, id: string) {
  res.cookies.set(DEVICE_COOKIE, id, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365,
    secure: process.env.NODE_ENV === "production",
  });
}

type Sess = { id: string; deviceId: string | null };

/** "ok" on the device the exam is bound to (or not bound yet), "other" on another one. */
export const deviceState = (s: Sess, device: string | null): "ok" | "other" =>
  !s.deviceId || s.deviceId === device ? "ok" : "other";

/** Bind a running session to this device if nothing is bound yet; returns the device it has now. */
export async function bindDevice(s: Sess, device: string, ip: string | null): Promise<string> {
  if (s.deviceId) return s.deviceId;
  const [row] = await db.update(examSessions).set({ deviceId: device, startIp: ip })
    .where(and(eq(examSessions.id, s.id), isNull(examSessions.deviceId)))
    .returning({ deviceId: examSessions.deviceId });
  if (row?.deviceId) return row.deviceId;
  const [now] = await db.select({ deviceId: examSessions.deviceId }).from(examSessions).where(eq(examSessions.id, s.id)).limit(1);
  return now?.deviceId ?? device;
}

/** A try from a second device: counted on the session (shown to staff) and logged. */
export async function noteOtherDevice(sessionId: string, actor: { id: string; email?: string | null }, ip: string | null) {
  await db.update(examSessions).set({
    proctor: sql`jsonb_set(COALESCE(NULLIF(${examSessions.proctor}, '')::jsonb, '{}'::jsonb), '{otherDevice}',
      to_jsonb(COALESCE((NULLIF(${examSessions.proctor}, '')::jsonb->>'otherDevice')::int, 0) + 1))::text`,
  }).where(eq(examSessions.id, sessionId));
  await logActivity({ actorId: actor.id, actorEmail: actor.email ?? null, action: "exam.other_device",
    targetType: "exam_session", targetId: sessionId, details: { ip } }).catch(() => {});
}

export const OTHER_DEVICE_ERROR = "Bu imtahan başqa cihazda açılıb. Həmin cihazda davam edin və ya müəllimə müraciət edin.";
