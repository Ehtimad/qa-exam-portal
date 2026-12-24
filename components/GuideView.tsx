import Link from "next/link";
import { guideFor } from "@/lib/guide";
import { ROLE_LABELS } from "@/lib/rbac";

/** The user guide for one role: a contents list and numbered steps per section. */
export default function GuideView({ role, switcher }: { role: string; switcher?: { base: string; roles: string[] } }) {
  const sections = guideFor(role);
  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">İstifadəçi təlimatı</h1>
      <p className="text-gray-500 text-sm mt-1">
        Rol: <span className="font-medium text-gray-700">{ROLE_LABELS[role] ?? role}</span>. Burada yalnız bu rolun gördüyü və edə bildiyi işlər yazılıb.
      </p>

      {switcher && (
        <div className="flex flex-wrap gap-1.5 mt-4">
          {switcher.roles.map((r) => (
            <Link key={r} href={`${switcher.base}?role=${r}`}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${r === role ? "bg-blue-600 text-white" : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
              {ROLE_LABELS[r] ?? r}
            </Link>
          ))}
        </div>
      )}

      <nav className="card mt-6">
        <h2 className="text-sm font-semibold text-gray-900 mb-2">Mündəricat</h2>
        <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-1 list-decimal list-inside text-sm">
          {sections.map((s) => (
            <li key={s.id}><a href={`#${s.id}`} className="text-blue-600 hover:text-blue-800">{s.title}</a></li>
          ))}
        </ol>
      </nav>

      <div className="space-y-4 mt-4">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="card scroll-mt-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 mb-3">
              <h2 className="text-lg font-semibold text-gray-900">{i + 1}. {s.title}</h2>
              {s.where && <span className="text-xs text-gray-500 bg-gray-100 rounded-md px-2 py-1 self-start">{s.where}</span>}
            </div>
            <ol className="space-y-2">
              {s.steps.map((t, k) => (
                <li key={k} className="flex gap-3 text-sm text-gray-700">
                  <span className="flex-none w-6 h-6 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold flex items-center justify-center">{k + 1}</span>
                  <span className="pt-0.5">{t}</span>
                </li>
              ))}
            </ol>
            {s.notes && (
              <ul className="mt-3 rounded-lg bg-amber-50 border border-amber-100 p-3 space-y-1">
                {s.notes.map((n, k) => <li key={k} className="text-sm text-amber-900">• {n}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
