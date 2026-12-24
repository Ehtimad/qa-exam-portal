import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isStaff } from "@/lib/rbac";
import GuideView from "@/components/GuideView";

export const metadata = { title: "Təlimat · QA Exam Portal" };

const ALL_ROLES = ["admin", "manager", "teacher", "reporter", "worker", "student"];

export default async function AdminHelpPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const session = await auth();
  if (!session || !isStaff(session.user.role)) redirect("/auth/signin");
  const own = session.user.role;
  // only the admin may look at the other roles' guides (to explain them to others)
  const { role: asked } = await searchParams;
  const role = own === "admin" && asked && ALL_ROLES.includes(asked) ? asked : own;
  return <GuideView role={role} switcher={own === "admin" ? { base: "/admin/help", roles: ALL_ROLES } : undefined} />;
}
