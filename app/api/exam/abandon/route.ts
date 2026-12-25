import { NextResponse } from "next/server";

// Closed: dropping an unanswered exam deleted it, so a student could look at the
// questions, drop it and draw a fresh set with a fresh clock. A started exam now
// stays until it is handed in, stopped by staff or closed when its time is over.
export async function POST() {
  return NextResponse.json({ error: "Başlanmış imtahandan imtina etmək olmur" }, { status: 410 });
}
