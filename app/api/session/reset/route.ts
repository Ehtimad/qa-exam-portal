import { NextRequest, NextResponse } from "next/server";

// Clears a session cookie the server no longer accepts and sends the user to sign in.
// (A page cannot clear cookies itself; the middleware would keep trusting the old one.)
export async function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/auth/signin?expired=1", req.url));
  for (const c of req.cookies.getAll()) {
    if (/^(__Secure-)?authjs\.session-token(\.\d+)?$/.test(c.name)) {
      res.cookies.set(c.name, "", { path: "/", maxAge: 0, secure: c.name.startsWith("__Secure-") });
    }
  }
  return res;
}
