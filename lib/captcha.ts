// Bot protection for public forms with Cloudflare Turnstile (free, no request limit).
// Off until both keys are set (Vercel → Settings → Environment Variables):
//   NEXT_PUBLIC_TURNSTILE_SITE_KEY  (shown in the page)
//   TURNSTILE_SECRET_KEY            (server only)
// With only one of them the check stays off, so a half-done setup never locks anyone out.

export function captchaEnabled(): boolean {
  return !!(process.env.TURNSTILE_SECRET_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
}

/** true when the token is a fresh, valid answer (or when the check is off). */
export async function verifyCaptcha(token: unknown, ip?: string): Promise<boolean> {
  if (!captchaEnabled()) return true;
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) return false;
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body, signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch (e) {
    console.error("[captcha] verify failed", e);
    return false;
  }
}

export const CAPTCHA_ERROR = "Robot yoxlamasını keçin (yenidən cəhd edin)";
