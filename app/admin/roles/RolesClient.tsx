"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PERMISSIONS, ROLES, defaultMatrix, type PermissionMatrix } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/rbac";

const STAFF_ROLES = ROLES.filter((r) => r !== "student");

export default function RolesClient({ initialPassPct, initialPermissions }: { initialPassPct: number; initialPermissions: PermissionMatrix }) {
  const router = useRouter();
  const [perms, setPerms] = useState<PermissionMatrix>(initialPermissions);
  const [passPct, setPassPct] = useState<number | "">(initialPassPct);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const has = (role: string, key: string) => role === "admin" || (perms[role] ?? []).includes(key);
  function toggle(role: string, key: string) {
    if (role === "admin") return;
    setPerms((p) => {
      const cur = p[role] ?? [];
      return { ...p, [role]: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key] };
    });
    setMsg(null);
  }

  async function save() {
    if (passPct === "" || passPct < 1 || passPct > 100) { setMsg({ ok: false, text: "Keçid faizi 1 ilə 100 arasında olmalıdır" }); return; }
    setSaving(true); setMsg(null);
    const res = await fetch("/api/admin/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passPct, permissions: perms }),
    });
    setSaving(false);
    if (res.ok) {
      const d = await res.json();
      setPerms(d.permissions); setPassPct(d.passPct);
      setMsg({ ok: true, text: "Saxlanıldı. Dəyişiklik bütün istifadəçilər üçün bir neçə saniyəyə qüvvəyə minir." });
      router.refresh();
    } else {
      const d = await res.json().catch(() => ({}));
      setMsg({ ok: false, text: d.error ?? "Xəta baş verdi" });
    }
  }

  const table = (section: "staff" | "student", roles: readonly string[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100">
            <th className="text-left py-2 pr-4 text-gray-500 font-medium">İcazə</th>
            {roles.map((r) => <th key={r} className="py-2 px-2 text-center text-gray-500 font-medium whitespace-nowrap">{ROLE_LABELS[r] ?? r}</th>)}
          </tr>
        </thead>
        <tbody>
          {PERMISSIONS.filter((p) => p.section === section).map((p) => (
            <tr key={p.key} className="border-b border-gray-50 hover:bg-gray-50">
              <td className="py-2.5 pr-4">
                <div className="text-gray-900">{p.label}</div>
                {p.hint && <div className="text-xs text-gray-500">{p.hint}</div>}
              </td>
              {roles.map((r) => (
                <td key={r} className="py-2.5 px-2 text-center">
                  <input type="checkbox" className="w-4 h-4 accent-blue-600 disabled:opacity-60"
                    checked={has(r, p.key)} disabled={r === "admin"} onChange={() => toggle(r, p.key)}
                    aria-label={`${ROLE_LABELS[r] ?? r}: ${p.label}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Rollar və icazələr</h1>
          <p className="text-gray-500 text-sm mt-1">Hər rolun nə edə biləcəyini seçin. Admin həmişə hər şeyi edə bilər.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setPerms(defaultMatrix()); setMsg(null); }} className="btn-secondary text-sm">Standarta qaytar</button>
          <button onClick={save} disabled={saving} className="btn-primary text-sm">{saving ? "Saxlanılır..." : "Saxla"}</button>
        </div>
      </div>

      {msg && <div className={`mb-4 p-3 rounded-lg text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.text}</div>}

      <div className="card mb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-1">Keçid faizi</h2>
        <p className="text-sm text-gray-500 mb-3">Bu faizdən yuxarı nəticə «Keçdi» sayılır və sertifikat verilir. Köhnə nəticələrin statusu da buna görə göstərilir.</p>
        <div className="flex items-center gap-2">
          <input type="number" min={1} max={100} value={passPct}
            onChange={(e) => { setPassPct(e.target.value === "" ? "" : Number(e.target.value)); setMsg(null); }}
            className="w-24 border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          <span className="text-gray-600 text-sm">%</span>
        </div>
      </div>

      <div className="card mb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-3">Panel icazələri</h2>
        {table("staff", STAFF_ROLES)}
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-1">Tələbə: öz qrupundan kənar</h2>
        <p className="text-sm text-gray-500 mb-3">Standart olaraq tələbə yalnız öz qrupunu, öz müəllimini və admini görür. Burada əlavə icazə verə bilərsiniz.</p>
        {table("student", ["student"])}
      </div>
    </div>
  );
}
