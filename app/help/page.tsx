import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isStaff } from "@/lib/rbac";
import StudentNav from "@/components/StudentNav";
import GuideView from "@/components/GuideView";

export const metadata = { title: "Təlimat · QA Exam Portal" };

export default async function HelpPage() {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  // staff read it inside the panel (unless looking at a student's view)
  if (isStaff(session.user.role) && !session.user.impersonatedBy) redirect("/admin/help");
  return (
    <div className="min-h-screen bg-gray-50">
      <StudentNav user={session.user} active="/help" />
      <GuideView role="student" />
    </div>
  );
}
