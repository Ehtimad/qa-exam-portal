export type UserRole = "student" | "admin" | "manager" | "reporter" | "worker" | "teacher";

export const ROLE_LABELS: Record<string, string> = {
  student:  "Tələbə",
  admin:    "Admin",
  manager:  "Menecer",
  reporter: "Reporter",
  worker:   "İşçi",
  teacher:  "Müəllim",
};

export const ROLE_COLORS: Record<string, string> = {
  admin:    "bg-purple-100 text-purple-700",
  manager:  "bg-blue-100 text-blue-700",
  reporter: "bg-teal-100 text-teal-700",
  worker:   "bg-orange-100 text-orange-700",
  teacher:  "bg-green-100 text-green-700",
  student:  "bg-gray-100 text-gray-600",
};

export function isStaff(role: string | null | undefined): boolean {
  return ["admin", "manager", "reporter", "worker", "teacher"].includes(role ?? "");
}

import { defaultMatrix, PERMISSIONS, type PermissionMatrix } from "./permissions";

// The live matrix. lib/settings.ts loads the admin's choices from the database
// before each request (see auth() in lib/auth.ts); until then the defaults apply.
let matrix: PermissionMatrix = defaultMatrix();
const KNOWN = new Set(PERMISSIONS.map((p) => p.key));

export function applyPermissions(m: PermissionMatrix) {
  const next = defaultMatrix();
  for (const [role, keys] of Object.entries(m)) next[role] = keys.filter((k) => KNOWN.has(k));
  matrix = next;
}

/** Admin can always do everything, so nobody can lock the admin out. */
export function can(role: string | null | undefined, key: string): boolean {
  if (role === "admin") return true;
  return !!role && (matrix[role] ?? []).includes(key);
}

export const canManageUsers       = (r: string) => can(r, "users.manage");
export const canDeleteUsers       = (r: string) => can(r, "users.delete");
export const canViewStudents      = (r: string) => can(r, "students.view");
export const canApproveStudents   = (r: string) => can(r, "students.approve");
export const canViewResults       = (r: string) => can(r, "results.view");
export const canExportResults     = (r: string) => can(r, "results.export");
export const canManageQuestions   = (r: string) => can(r, "questions.manage");
export const canUploadQuestions   = (r: string) => can(r, "questions.upload");
export const canManageExams       = (r: string) => can(r, "exams.manage");
export const canViewAnalytics     = (r: string) => can(r, "analytics.view");
export const canManageGroups      = (r: string) => can(r, "groups.manage");
export const canManageMaterials   = (r: string) => can(r, "materials.manage");
export const canSendNotifications = (r: string) => can(r, "notifications.send");
export const canManageAds         = (r: string) => can(r, "ads.manage");
export const canGiveFeedback      = (r: string) => can(r, "feedback.use");
export const canManageForms       = (r: string) => can(r, "forms.manage");

/** Roles are given only by the admin (fixed: this is what guards the role page itself). */
export function canAssignRoles(role: string): boolean {
  return role === "admin";
}
