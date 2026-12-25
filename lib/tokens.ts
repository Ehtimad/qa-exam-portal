// One-time links (e-mail confirmation, password reset): the link carries a random
// token, the database keeps only its SHA-256, so a leaked database opens nothing.
import { createHash, randomBytes } from "node:crypto";

export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The site's own address for links in e-mails (AUTH_URL first: never a Host header from the request). */
export function siteUrl(fallbackOrigin: string): string {
  return (process.env.AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || fallbackOrigin).replace(/\/+$/, "");
}

/** How long an e-mail confirmation link stays valid (a new one can be sent from the sign-in page). */
export const CONFIRM_HOURS = 24;
