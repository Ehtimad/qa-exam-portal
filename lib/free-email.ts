import { db } from "./db";
import { users } from "./schema";
import { and, inArray, isNotNull, isNull, sql } from "drizzle-orm";

// A deleted account keeps its row (results, history), and e-mails are unique: so a
// deleted account's address is moved aside ("…#deleted-<id>") when the same address
// signs up or is added again. The old results stay with the old, deleted account.

/** true when a live (not deleted) account already uses this address. */
export async function emailTaken(email: string): Promise<boolean> {
  const [row] = await db.select({ id: users.id }).from(users)
    .where(and(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`, isNull(users.deletedAt))).limit(1);
  return !!row;
}

/** Free the given addresses from deleted accounts, so new accounts can use them. */
export async function freeDeletedEmails(emails: string[]): Promise<void> {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (list.length === 0) return;
  await db.update(users).set({ email: sql`${users.email} || '#deleted-' || ${users.id}` })
    .where(and(inArray(sql`lower(${users.email})`, list), isNotNull(users.deletedAt)));
}
