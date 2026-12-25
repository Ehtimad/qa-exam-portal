import { rawSql } from "./raw-sql";

const WINDOW_MINUTES = 15;
const MAX_ATTEMPTS = 10;

function getSQL() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL not set");
  return rawSql(url);
}

export async function checkLoginRateLimit(
  email: string,
  max = MAX_ATTEMPTS
): Promise<{ blocked: boolean; attemptsLeft: number }> {
  const sql = getSQL();
  const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();

  // Upsert: reset window if expired, otherwise increment counter
  const rows = await sql`
    INSERT INTO login_rate_limits (email, attempts, window_start)
    VALUES (${email.toLowerCase()}, 1, NOW())
    ON CONFLICT (email) DO UPDATE SET
      attempts     = CASE
                       WHEN login_rate_limits.window_start < ${windowStart}::timestamptz THEN 1
                       ELSE login_rate_limits.attempts + 1
                     END,
      window_start = CASE
                       WHEN login_rate_limits.window_start < ${windowStart}::timestamptz THEN NOW()
                       ELSE login_rate_limits.window_start
                     END
    RETURNING attempts
  `;

  const attempts = (rows[0]?.attempts as number) ?? 1;
  return {
    blocked: attempts > max,
    attemptsLeft: Math.max(0, max - attempts),
  };
}

export async function resetLoginRateLimit(email: string): Promise<void> {
  const sql = getSQL();
  await sql`DELETE FROM login_rate_limits WHERE email = ${email.toLowerCase()}`;
}

/**
 * Failed sign-ins, so a classmate cannot lock someone out and a script cannot try
 * many accounts: per device-IP + e-mail (10), per IP over all e-mails (100, a class
 * behind one school IP still fits) and per e-mail from anywhere (50).
 */
const LOGIN_KEYS = (email: string, ip: string) => [
  { key: `login:${ip}:${email}`, max: 10 },
  { key: `loginip:${ip}`, max: 100 },
  { key: `loginmail:${email}`, max: 50 },
];

/** true when one of the sign-in counters is over its limit (does not count). */
export async function loginLocked(email: string, ip: string): Promise<boolean> {
  const sql = getSQL();
  const keys = LOGIN_KEYS(email.toLowerCase(), ip || "unknown");
  const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
  const rows = await sql`SELECT email, attempts FROM login_rate_limits
    WHERE email = ANY(${keys.map((k) => k.key)}) AND window_start >= ${windowStart}::timestamptz`;
  return keys.some((k) => rows.some((r) => r.email === k.key && (r.attempts as number) >= k.max));
}

/** Count one failed sign-in. */
export async function noteLoginFailure(email: string, ip: string): Promise<void> {
  for (const k of LOGIN_KEYS(email.toLowerCase(), ip || "unknown")) await checkLoginRateLimit(k.key, k.max);
}

/** A correct password clears this device's counter for the account. */
export async function clearLoginFailures(email: string, ip: string): Promise<void> {
  await resetLoginRateLimit(`login:${ip || "unknown"}:${email.toLowerCase()}`);
}

/** Count one hit for `key` in a window of `windowMinutes`; returns the hits so far. */
async function hit(key: string, windowMinutes: number): Promise<number> {
  const sql = getSQL();
  const windowStart = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
  const rows = await sql`
    INSERT INTO login_rate_limits (email, attempts, window_start)
    VALUES (${key}, 1, NOW())
    ON CONFLICT (email) DO UPDATE SET
      attempts     = CASE WHEN login_rate_limits.window_start < ${windowStart}::timestamptz THEN 1 ELSE login_rate_limits.attempts + 1 END,
      window_start = CASE WHEN login_rate_limits.window_start < ${windowStart}::timestamptz THEN NOW() ELSE login_rate_limits.window_start END
    RETURNING attempts`;
  return (rows[0]?.attempts as number) ?? 1;
}

export function clientIp(headers: Headers): string {
  return (headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || headers.get("x-real-ip") || "unknown";
}

/**
 * Public forms (sign-up, forgotten password, new confirmation link), per IP:
 *  - more than 3 in 1 minute looks like a script (load / stress test): the IP is shut out for an hour;
 *  - more than 3 in 10 minutes: refused until the window ends.
 * Returns the message to show, or null when the request may go on.
 */
export async function publicFormLimit(form: string, ip: string): Promise<string | null> {
  try {
    const sql = getSQL();
    const ban = `ban:${form}:${ip}`;
    const [b] = await sql`SELECT 1 FROM login_rate_limits WHERE email = ${ban} AND window_start > NOW() - INTERVAL '60 minutes'`;
    if (b) return "Bu ünvandan çox sayda sorğu gəldi. 1 saat sonra yenidən yoxlayın";

    const perMinute = await hit(`m1:${form}:${ip}`, 1);
    if (perMinute > 3) {
      await sql`
        INSERT INTO login_rate_limits (email, attempts, window_start) VALUES (${ban}, 1, NOW())
        ON CONFLICT (email) DO UPDATE SET window_start = NOW()`;
      return "Bu ünvandan çox sayda sorğu gəldi. 1 saat sonra yenidən yoxlayın";
    }
    const perTen = await hit(`m10:${form}:${ip}`, 10);
    if (perTen > 3) return "Çox cəhd. 10 dəqiqə sonra yenidən yoxlayın";
    return null;
  } catch {
    return null; // the limit never blocks the form when the database hiccups
  }
}
