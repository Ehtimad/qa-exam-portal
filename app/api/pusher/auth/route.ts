import { auth } from "@/lib/auth";
import { pusher } from "@/lib/pusher";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.text();
  const params = new URLSearchParams(body);
  const socketId = params.get("socket_id");
  const channel = params.get("channel_name");
  // a private channel carries one user's messages and notifications (only theirs),
  // or one group's notices (only its members)
  const own = channel === `private-user-${session.user.id}`
    || (!!session.user.groupId && channel === `private-group-${session.user.groupId}`);
  if (!socketId || !channel || !own) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const authResponse = pusher.authorizeChannel(socketId, channel, {
    user_id: session.user.id,
    user_info: { name: session.user.name, role: session.user.role },
  });

  return NextResponse.json(authResponse);
}
