import Link from "next/link";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";
import { and, eq, gt } from "drizzle-orm";
import { hashToken } from "@/lib/tokens";

// Opens from the e-mailed link: marks the address as confirmed.
export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  let state: "ok" | "bad" = "bad";
  let waitsApproval = false;
  if (token.length >= 20) {
    const [u] = await db.select({ id: users.id, emailVerified: users.emailVerified, role: users.role }).from(users)
      .where(and(eq(users.emailConfirmHash, hashToken(token)), gt(users.emailConfirmExpires, new Date()))).limit(1);
    if (u) {
      await db.update(users).set({ emailConfirmHash: null, emailConfirmExpires: null }).where(eq(users.id, u.id));
      state = "ok";
      waitsApproval = !u.emailVerified;
    }
  }
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="card max-w-md w-full text-center">
        {state === "ok" ? (
          <>
            <div className="text-4xl mb-3">✅</div>
            <h1 className="text-xl font-bold text-gray-900 mb-2">E-poçtunuz təsdiqləndi</h1>
            <p className="text-gray-600 text-sm mb-5">
              {waitsApproval ? "İndi hesabınız müəllim və ya admin təsdiqini gözləyir. Təsdiqdən sonra daxil ola bilərsiniz." : "İndi daxil ola bilərsiniz."}
            </p>
          </>
        ) : (
          <>
            <div className="text-4xl mb-3">⚠️</div>
            <h1 className="text-xl font-bold text-gray-900 mb-2">Link etibarsızdır</h1>
            <p className="text-gray-600 text-sm mb-5">Link artıq istifadə olunub və ya vaxtı keçib. Giriş səhifəsində yeni link istəyə bilərsiniz.</p>
          </>
        )}
        <Link href="/auth/signin" className="btn-primary inline-block">Girişə keç</Link>
      </div>
    </div>
  );
}
