"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type Ctx = { selected: Set<string>; toggle: (id: string) => void; setAll: (ids: string[], on: boolean) => void; clear: () => void };
const BulkCtx = createContext<Ctx | null>(null);
export const useBulk = () => useContext(BulkCtx);

export function BulkProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setAll = (ids: string[], on: boolean) => setSelected((s) => { const n = new Set(s); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; });
  return <BulkCtx.Provider value={{ selected, toggle, setAll, clear: () => setSelected(new Set()) }}>{children}</BulkCtx.Provider>;
}

/** Header cell: selects every student on this page */
export function BulkSelectAll({ ids }: { ids: string[] }) {
  const b = useBulk();
  if (!b) return null;
  const all = ids.length > 0 && ids.every((id) => b.selected.has(id));
  return (
    <th className="w-8 px-3 py-3">
      <input type="checkbox" aria-label="Hamısını seç" checked={all} onChange={(e) => b.setAll(ids, e.target.checked)} className="rounded" />
    </th>
  );
}

export function BulkCheckCell({ id }: { id: string }) {
  const b = useBulk();
  if (!b) return null;
  return (
    <td className="w-8 px-3 py-3">
      <input type="checkbox" aria-label="Seç" checked={b.selected.has(id)} onChange={() => b.toggle(id)} className="rounded" />
    </td>
  );
}

/** Appears once something is chosen: move the chosen students to a group */
export function BulkBar({ groups }: { groups: { id: string; name: string }[] }) {
  const b = useBulk();
  const router = useRouter();
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!b || (b.selected.size === 0 && !msg)) return null;

  async function move() {
    if (!b) return;
    const target = groupId === "__none" ? null : groupId;
    if (!groupId) { setMsg("Qrup seçin"); return; }
    const name = target ? groups.find((g) => g.id === target)?.name : "qrupsuz";
    if (!confirm(`${b.selected.size} tələbə «${name}» qrupuna keçirilsin? Bitməmiş imtahanları sıfırlanacaq.`)) return;
    setBusy(true); setMsg("");
    const res = await fetch("/api/admin/users/bulk-group", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userIds: [...b.selected], groupId: target }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg(d.error ?? "Xəta"); return; }
    setMsg(`${d.moved} tələbə keçirildi${d.skipped ? `, ${d.skipped} ötürüldü` : ""}`);
    b.clear();
    router.refresh();
    setTimeout(() => setMsg(""), 4000);
  }

  return (
    <div className="sticky bottom-4 z-20 mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 shadow">
      {b.selected.size > 0 && <span className="text-sm font-medium text-blue-900">{b.selected.size} tələbə seçildi</span>}
      {b.selected.size > 0 && (
        <>
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">— Yeni qrup —</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            <option value="__none">Qrupsuz</option>
          </select>
          <button onClick={move} disabled={busy} className="btn-primary py-1.5 px-4 text-sm">{busy ? "Keçirilir..." : "Qrupa keçir"}</button>
          <button onClick={() => b.clear()} className="text-sm text-gray-600 hover:text-gray-900">Seçimi təmizlə</button>
        </>
      )}
      {msg && <span className="text-sm text-blue-800">{msg}</span>}
    </div>
  );
}
