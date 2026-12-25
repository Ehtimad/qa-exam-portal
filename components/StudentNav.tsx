import Link from "next/link";
import { signOut } from "@/lib/auth";
import NotificationBell from "@/components/NotificationBell";
import NavBadges from "@/components/NavBadges";
import NavMenu from "@/components/NavMenu";
import ReturnToAdmin from "@/components/ReturnToAdmin";
import { pendingSurveyCount } from "@/lib/surveys";

interface NavUser {
  id: string;
  name?: string | null;
  role: string;
  groupId?: string | null;
  impersonatedBy?: string | null;
}

const LINKS = [
  { href: "/exams", label: "İmtahanlarım" },
  { href: "/dashboard/materials", label: "Materiallar" },
  { href: "/dashboard/surveys", label: "Sorğular" },
  { href: "/dashboard/feedback", label: "Rəylər" },
  { href: "/help", label: "Təlimat" },
];

/**
 * Student top bar. On a phone the links fold into a ☰ menu; from md up they sit in one row.
 */
export default async function StudentNav({ user, active }: { user: NavUser; active?: string }) {
  // surveys waiting for an answer show as a red count next to «Sorğular»
  const pending = user.role === "student" ? await pendingSurveyCount(user.id) : 0;
  const linkCls = (href: string) =>
    `text-sm font-medium ${active === href ? "text-blue-600" : "text-gray-600 hover:text-gray-900"}`;

  const signOutForm = (
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
      <button type="submit" className="btn-secondary text-sm py-1.5 px-3">Çıxış</button>
    </form>
  );

  return (
    <nav className="bg-white border-b border-gray-200 px-4 py-3 relative">
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
        <Link href="/dashboard" className="font-semibold text-gray-900 whitespace-nowrap">QA Exam Portal</Link>

        <NavMenu always={<NotificationBell userId={user.id} groupId={user.groupId ?? null} />}>
          <Link href="/dashboard" className={`md:hidden ${linkCls("/dashboard")}`}>Kabinet</Link>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={`${linkCls(l.href)} inline-flex items-center gap-1`}>
              {l.label}
              {l.href === "/dashboard/surveys" && pending > 0 && (
                <span className="min-w-[1.25rem] h-5 px-1 rounded-full bg-red-500 text-white text-xs font-semibold inline-flex items-center justify-center" aria-label={`${pending} yeni sorğu`}>{pending}</span>
              )}
            </Link>
          ))}
          <NavBadges userId={user.id} msgHref="/messages" linkClass="text-sm text-gray-600 hover:text-gray-900 font-medium" />
          <span className="text-sm text-gray-500">{user.name}</span>
          {user.impersonatedBy && (
            <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-lg font-medium self-start md:self-auto">Admin görünüşü</span>
          )}
          {user.impersonatedBy && (
            <ReturnToAdmin />
          )}
          <Link href="/profile" className="text-sm text-blue-600 hover:text-blue-700 font-medium">Məlumatlarım</Link>
          {user.role === "admin" && (
            <Link href="/admin" className="text-sm bg-purple-600 text-white px-3 py-1.5 rounded-lg hover:bg-purple-700 self-start md:self-auto">Admin Panel</Link>
          )}
          <div>{signOutForm}</div>
        </NavMenu>
      </div>
    </nav>
  );
}
