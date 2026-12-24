import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { canAssignRoles } from "@/lib/rbac";
import { getPassPct, getPermissionMatrix } from "@/lib/settings";
import RolesClient from "./RolesClient";

export const metadata = { title: "Rollar və icazələr · QA Exam Portal" };

export default async function RolesPage() {
  const session = await auth();
  if (!session || !canAssignRoles(session.user.role)) redirect("/admin");
  const [passPct, permissions] = await Promise.all([getPassPct(), getPermissionMatrix()]);
  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <RolesClient initialPassPct={passPct} initialPermissions={permissions} />
    </div>
  );
}
