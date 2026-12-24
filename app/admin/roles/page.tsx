import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { canAssignRoles } from "@/lib/rbac";
import { getPermissionMatrix } from "@/lib/settings";
import RolesClient from "./RolesClient";

export const metadata = { title: "Rollar və icazələr · QA Exam Portal" };

export default async function RolesPage() {
  const session = await auth();
  if (!session || !canAssignRoles(session.user.role)) redirect("/admin");
  const permissions = await getPermissionMatrix();
  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <RolesClient initialPermissions={permissions} />
    </div>
  );
}
