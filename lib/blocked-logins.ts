// Logins that must never work on the live site: the old built-in admin, and staff
// accounts with a password that was published in this public repository.

const BLOCKED_EMAILS = ["admin@exam.local"];
const PUBLISHED_PASSWORDS = ["Admin@123", "Student@123"];

const isLive = () => process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_LOGINS !== "1";

/** A password everyone can read in the repo (refused as a new password everywhere). */
export const isPublishedPassword = (password: string) => PUBLISHED_PASSWORDS.includes(password);

/** On the live site: the old default admin e-mail, whatever the password. */
export function isBlockedLogin(email: string, password?: string): boolean {
  if (!isLive()) return false;
  void password;
  return BLOCKED_EMAILS.includes(email.trim().toLowerCase());
}

/**
 * On the live site, a correct but published password: staff are refused (they can
 * reset it or ask an admin); a student gets in only to choose a new password at once.
 */
export function publishedPasswordAction(role: string, password: string): "ok" | "refuse" | "force-change" {
  if (!isLive() || !isPublishedPassword(password)) return "ok";
  return role === "student" ? "force-change" : "refuse";
}
