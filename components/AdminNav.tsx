import { auth, signOut } from "@/lib/auth";
import Link from "next/link";
import {
  canManageUsers, canViewResults, canViewAnalytics,
  canManageQuestions, canManageExams, canManageGroups,
  canManageMaterials, canSendNotifications, canManageAds,
  canGiveFeedback, canManageForms, canViewStudents, canAssignRoles,
} from "@/lib/rbac";
import NavBadges from "./NavBadges";
import AdminTabs from "./AdminTabs";

export default async function AdminNav({ current }: { current?: string }) {
  const session = await auth();
  if (!session) return null;
  const role = session.user.role;

  const links: { key: string; href: string; label: string; show: boolean }[] = [
    { key: "dashboard",     href: "/admin",                label: "Dashboard",     show: true },
    { key: "users",         href: "/admin/users",          label: "İstifadəçilər", show: canViewStudents(role) },
    { key: "results",       href: "/admin/results",        label: "Nəticələr",     show: canViewResults(role) },
    { key: "questions",     href: "/admin/questions",      label: "Suallar",       show: canManageQuestions(role) },
    { key: "exams",         href: "/admin/exams",          label: "İmtahanlar",    show: canManageExams(role) },
    { key: "analytics",     href: "/admin/analytics",      label: "Analitika",     show: canViewAnalytics(role) },
    { key: "groups",        href: "/admin/groups",         label: "Qruplar",       show: canManageGroups(role) },
    { key: "materials",     href: "/admin/materials",      label: "Materiallar",   show: canManageMaterials(role) },
    { key: "notifications", href: "/admin/notifications",  label: "Bildirişlər",   show: canSendNotifications(role) },
    { key: "ads",           href: "/admin/advertisements", label: "Elanlar",       show: canManageAds(role) },
    { key: "online",        href: "/admin/online",         label: "Online",        show: canManageUsers(role) },
    { key: "activity",      href: "/admin/activity",       label: "Fəaliyyət",     show: canManageUsers(role) },
    { key: "feedback",      href: "/admin/feedback",       label: "Rəylər",        show: canGiveFeedback(role) },
    { key: "teacher-forms", href: "/admin/teacher-forms",  label: "Sorğular",      show: canManageForms(role) },
    { key: "roles",         href: "/admin/roles",          label: "Rollar",        show: canAssignRoles(role) },
  ];

  // Two rows: title + messages + sign-out on top, the sections as one row of tabs
  // underneath (it scrolls sideways when the screen is narrow instead of wrapping).
  return (
    <nav className="bg-white border-b border-gray-200">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center justify-between gap-3 h-12">
          <Link href="/admin" className="font-semibold text-gray-900 whitespace-nowrap">
            {role === "teacher" ? "Müəllim Paneli" : "Admin Panel"}
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/admin/help" className="text-sm font-medium text-gray-600 hover:text-gray-900">Təlimat</Link>
            <NavBadges
              userId={session.user.id}
              msgHref="/messages"
              linkClass={`text-sm font-medium ${current === "messages" ? "text-blue-600" : "text-gray-600 hover:text-gray-900"}`}
            />
            <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
              <button type="submit" className="btn-secondary text-sm py-1.5 px-3">Çıxış</button>
            </form>
          </div>
        </div>
        <AdminTabs links={links.filter((l) => l.show).map(({ href, label }) => ({ href, label }))} />
      </div>
    </nav>
  );
}
