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

  // Related sections share one menu, so the row stays short.
  const groups: { label: string; links: { href: string; label: string; show: boolean }[] }[] = [
    { label: "Dashboard", links: [
      { href: "/admin",                label: "Dashboard",     show: true },
    ] },
    { label: "İstifadəçilər", links: [
      { href: "/admin/users",          label: "İstifadəçilər", show: canViewStudents(role) },
      { href: "/admin/groups",         label: "Qruplar",       show: canManageGroups(role) },
      { href: "/admin/online",         label: "Online",        show: canManageUsers(role) },
      { href: "/admin/activity",       label: "Fəaliyyət",     show: canManageUsers(role) },
      { href: "/admin/roles",          label: "Rollar",        show: canAssignRoles(role) },
    ] },
    { label: "İmtahan", links: [
      { href: "/admin/exams",          label: "İmtahanlar",    show: canManageExams(role) },
      { href: "/admin/questions",      label: "Suallar",       show: canManageQuestions(role) },
      { href: "/admin/live",           label: "Canlı imtahanlar", show: canManageExams(role) },
    ] },
    { label: "Nəticələr", links: [
      { href: "/admin/results",        label: "Nəticələr",     show: canViewResults(role) },
      { href: "/admin/analytics",      label: "Analitika",     show: canViewAnalytics(role) },
      { href: "/admin/question-stats", label: "Sual analitikası", show: canViewAnalytics(role) },
      { href: "/admin/similar-answers", label: "Oxşar cavablar", show: canViewAnalytics(role) },
    ] },
    { label: "Məzmun", links: [
      { href: "/admin/materials",      label: "Materiallar",   show: canManageMaterials(role) },
      { href: "/admin/notifications",  label: "Bildirişlər",   show: canSendNotifications(role) },
      { href: "/admin/advertisements", label: "Elanlar",       show: canManageAds(role) },
    ] },
    { label: "Rəy", links: [
      { href: "/admin/feedback",       label: "Rəylər",        show: canGiveFeedback(role) },
      { href: "/admin/teacher-forms",  label: "Sorğular",      show: canManageForms(role) },
    ] },
  ];

  // Two rows: title + messages + sign-out on top, the section menus underneath.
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
        <AdminTabs groups={groups.map((g) => ({ label: g.label, links: g.links.filter((l) => l.show).map(({ href, label }) => ({ href, label })) }))} />
      </div>
    </nav>
  );
}
