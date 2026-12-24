// What each role may do. Admin can change this on the «Rollar» page; these are the
// defaults (the rules the app had before the page existed). No DB access here:
// the file is also bundled for the browser.

export const ROLES = ["admin", "manager", "teacher", "reporter", "worker", "student"] as const;
export type Role = (typeof ROLES)[number];

export interface PermissionDef {
  key: string;
  label: string;
  hint?: string;
  section: "staff" | "student";
  defaults: Role[];
}

export const PERMISSIONS: PermissionDef[] = [
  // panel work
  { key: "users.manage",       section: "staff", label: "İstifadəçiləri idarə etmək", hint: "yaratmaq, redaktə, şifrə, Online və Fəaliyyət", defaults: ["admin"] },
  { key: "users.delete",       section: "staff", label: "İstifadəçini silmək", defaults: ["admin"] },
  { key: "students.view",      section: "staff", label: "Tələbə siyahısına baxmaq", defaults: ["admin", "manager", "reporter", "teacher"] },
  { key: "students.approve",   section: "staff", label: "Tələbəni təsdiqləmək / bloklamaq", defaults: ["admin", "teacher"] },
  { key: "results.view",       section: "staff", label: "Nəticələrə baxmaq", defaults: ["admin", "manager", "reporter", "teacher"] },
  { key: "results.export",     section: "staff", label: "Nəticələri Excel / PDF yükləmək", defaults: ["admin", "manager", "reporter"] },
  { key: "questions.manage",   section: "staff", label: "Sualları idarə etmək", defaults: ["admin", "manager", "worker", "teacher"] },
  { key: "questions.upload",   section: "staff", label: "Sualları CSV ilə yükləmək", defaults: ["admin", "manager", "worker"] },
  { key: "exams.manage",       section: "staff", label: "İmtahan yaratmaq və idarə etmək", defaults: ["admin", "manager", "teacher"] },
  { key: "analytics.view",     section: "staff", label: "Analitikaya baxmaq", defaults: ["admin", "manager", "reporter"] },
  { key: "groups.manage",      section: "staff", label: "Qrupları idarə etmək", defaults: ["admin", "manager"] },
  { key: "materials.manage",   section: "staff", label: "Materialları idarə etmək", defaults: ["admin", "manager", "teacher"] },
  { key: "notifications.send", section: "staff", label: "Bildiriş göndərmək", defaults: ["admin", "manager", "teacher"] },
  { key: "ads.manage",         section: "staff", label: "Elanları idarə etmək", defaults: ["admin", "manager"] },
  { key: "forms.manage",       section: "staff", label: "Sorğuları idarə etmək", defaults: ["admin", "manager", "teacher"] },
  { key: "feedback.use",       section: "staff", label: "Rəylər bölməsi", hint: "rəy vermək və almaq", defaults: ["admin", "teacher", "student"] },
  // what a student sees beyond their own group / teacher
  { key: "student.message_any",       section: "student", label: "Öz qrupundan kənar tələbələrə yazmaq", hint: "bağlı olanda yalnız öz qrupu, öz müəllimi və admin", defaults: [] },
  { key: "student.feedback_any",      section: "student", label: "İstənilən müəllimə rəy vermək", hint: "bağlı olanda yalnız öz müəlliminə", defaults: [] },
  { key: "student.materials_all",     section: "student", label: "Bütün qrupların materiallarını görmək", hint: "bağlı olanda yalnız öz qrupu və ümumi materiallar", defaults: [] },
];

export type PermissionMatrix = Record<string, string[]>; // role -> permission keys

export function defaultMatrix(): PermissionMatrix {
  const m: PermissionMatrix = {};
  for (const r of ROLES) m[r] = PERMISSIONS.filter((p) => p.defaults.includes(r)).map((p) => p.key);
  return m;
}

export const DEFAULT_PASS_PCT = 70;
