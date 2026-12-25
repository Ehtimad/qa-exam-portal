import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { db } from "./db";
import { users, accounts, sessions, verificationTokens, impersonationTokens } from "./schema";
import { eq, and, gt, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authConfig } from "@/auth.config";
import { loginLocked, noteLoginFailure, clearLoginFailures } from "./rate-limit";
import { isBlockedLogin, publishedPasswordAction } from "./blocked-logins";
import { loadSettings } from "./settings";
import { initDatabase } from "./init-db";
import { verifyCaptcha } from "./captcha";

// The reason reaches the sign-in page as ?code=… (only after a correct password)
class SignInReason extends CredentialsSignin {
  constructor(code: "blocked" | "unconfirmed" | "pending" | "captcha") { super(); this.code = code; }
}

const nextAuth = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  providers: [
    Credentials({
      credentials: {
        email:              { label: "Email", type: "email" },
        captchaToken:       { label: "Captcha", type: "text" },
        password:           { label: "Password", type: "password" },
        impersonationToken: { label: "Impersonation Token", type: "text" },
      },
      async authorize(credentials, request) {
        // the sign-in reads the newest user columns: make sure they exist
        await initDatabase();
        // ── Impersonation path ───────────────────────────────────────
        if (credentials?.impersonationToken) {
          const token = credentials.impersonationToken as string;
          const [row] = await db
            .select()
            .from(impersonationTokens)
            .where(
              and(
                eq(impersonationTokens.token, token),
                gt(impersonationTokens.expiresAt, new Date())
              )
            )
            .limit(1);

          if (!row) return null;

          // Consume token (one-time use)
          await db.delete(impersonationTokens).where(eq(impersonationTokens.token, token));

          const [target] = await db
            .select()
            .from(users)
            .where(eq(users.id, row.targetUserId))
            .limit(1);

          if (!target) return null;

          // a token the admin made for their own account is the way back from a student view
          const returning = row.adminId === row.targetUserId;
          return {
            id: target.id,
            name: target.name,
            email: target.email,
            image: target.image,
            role: target.role,
            groupId: target.groupId,
            impersonatedBy: returning ? null : row.adminId,
          } as never;
        }

        // ── Normal credentials path ──────────────────────────────────
        const parsed = z
          .object({ email: z.string().email(), password: z.string().min(6) })
          .safeParse(credentials);
        if (!parsed.success) return null;

        // bot check first: a script never reaches the password or the counters
        const ip = (request?.headers?.get("x-forwarded-for") ?? "").split(",")[0].trim() || undefined;
        if (!await verifyCaptcha(credentials?.captchaToken, ip)) throw new SignInReason("captcha");

        const email = parsed.data.email.trim().toLowerCase();
        // too many failed tries from this device for this account (or from this IP, or for this account)
        if (await loginLocked(email, ip ?? "").catch(() => false)) return null;
        // the old built-in admin and the passwords published in the repo never open the live site
        if (isBlockedLogin(email, parsed.data.password)) {
          await noteLoginFailure(email, ip ?? "").catch(() => {});
          return null;
        }

        const [user] = await db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${parsed.data.email.trim().toLowerCase()}`)
          .limit(1);

        if (!user || !user.password) { await noteLoginFailure(email, ip ?? "").catch(() => {}); return null; }

        const valid = await bcrypt.compare(parsed.data.password, user.password);
        if (!valid) { await noteLoginFailure(email, ip ?? "").catch(() => {}); return null; }

        // Reset counter on successful password match
        await clearLoginFailures(email, ip ?? "").catch(() => {});

        // Soft-delete check
        if (user.deletedAt) return null;

        // Block check
        if (user.isBlocked) throw new SignInReason("blocked");
        // the e-mail link of a self sign-up is not opened yet
        if (user.emailConfirmHash) throw new SignInReason("unconfirmed");

        // a password published in the repo: staff are refused, a student must change it now
        const published = publishedPasswordAction(user.role, parsed.data.password);
        if (published === "refuse") return null;
        if (published === "force-change" && !user.mustChangePassword) {
          await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, user.id));
          user.mustChangePassword = true;
        }

        // Staff made by an admin bypass e-mail verification; students and
        // self-registered teachers wait for approval
        const staffRoles = ["admin", "manager", "reporter", "worker"];
        if (!staffRoles.includes(user.role) && !user.emailVerified) throw new SignInReason("pending");

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
          groupId: user.groupId,
          mustChangePassword: user.mustChangePassword,
        } as never;
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: string }).role;
        token.groupId = (user as { groupId?: string }).groupId;
        token.impersonatedBy = (user as { impersonatedBy?: string }).impersonatedBy;
        token.mustChangePassword = !!(user as { mustChangePassword?: boolean }).mustChangePassword;
      }
      // The account is read again after a password change and once a minute:
      // a blocked or deleted user is signed out, a new role or group applies.
      const now = Date.now();
      if (token.id && (user || trigger === "update" || now - ((token.checkedAt as number) ?? 0) > 60_000)) {
        const [row] = await db
          .select({ must: users.mustChangePassword, role: users.role, groupId: users.groupId, blocked: users.isBlocked, deletedAt: users.deletedAt })
          .from(users).where(eq(users.id, token.id as string)).limit(1);
        if (!row || row.blocked || row.deletedAt) return null;
        token.mustChangePassword = !!row.must;
        // The edge middleware reads only the cookie: a role changed since sign-in must
        // be signed in again, or the middleware and the page send each other back and forth.
        if (!user && trigger !== "update" && row.role !== token.role) token.stale = true;
        token.role = row.role;
        token.groupId = row.groupId ?? undefined;
        token.checkedAt = now;
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.groupId = token.groupId as string | undefined;
        session.user.impersonatedBy = token.impersonatedBy as string | undefined;
        session.user.mustChangePassword = !!token.mustChangePassword;
        session.user.stale = !!token.stale;
      }
      return session;
    },
  },
});

declare module "next-auth" {
  interface User {
    role?: string;
    groupId?: string | null;
    groupName?: string | null;
    impersonatedBy?: string | null;
  }
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role: string;
      groupId?: string | null;
      groupName?: string | null;
      impersonatedBy?: string | null;
      mustChangePassword?: boolean;
      stale?: boolean;
    };
  }
}

export const { handlers, signIn, signOut, unstable_update: updateSession } = nextAuth;

/**
 * The signed-in session. Also refreshes the admin's role permissions (cached
 * for a few seconds) so every can…() check after it uses the current rules.
 */
export async function auth() {
  // Pages read the newest columns. The schema update runs at server start; when a
  // cold start cut it off, the first request finishes it (free once it is done).
  await initDatabase().catch((e) => console.error("[init-db]", e));
  const [session] = await Promise.all([nextAuth.auth(), loadSettings()]);
  if (!session?.user || session.user.stale) await resetIfStalePage(!!session?.user);
  return session?.user?.stale ? null : session;
}

const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

/**
 * A page request with a session cookie the server no longer accepts (deleted or
 * blocked account, changed role): the cookie is cleared by /api/session/reset and the
 * user signs in again. API requests just get no session, as before.
 */
async function resetIfStalePage(hasUser: boolean) {
  let hasCookie = hasUser, isPage = false;
  try {
    const [c, h] = await Promise.all([cookies(), headers()]);
    hasCookie ||= c.getAll().some((k) => SESSION_COOKIES.some((n) => k.name === n || k.name.startsWith(`${n}.`)));
    isPage = h.get("rsc") === "1" || (h.get("accept") ?? "").includes("text/html");
  } catch { return; } // outside a request
  if (hasCookie && isPage) redirect("/api/session/reset");
}
