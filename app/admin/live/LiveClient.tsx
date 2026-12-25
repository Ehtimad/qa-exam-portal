"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export type LiveRow = {
  id: string; name: string; email: string; group: string | null; examTitle: string;
  answered: number; total: number; startedAt: string; secondsLeft: number | null;
  awaySince: string | null; pageExits: number; tabSwitches: number; reopened: boolean;
  otherDevice: number; fullscreenExits: number; copyAttempts: number; startIp: string | null;
};

const hm = (iso: string) => new Date(iso).toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function LiveClient({ rows }: { rows: LiveRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [, setNow] = useState(0);

  // fresh data every 15 s, and a ticking clock in between
  useEffect(() => { setLoadedAt(Date.now()); }, [rows]);
  useEffect(() => {
    const r = setInterval(() => router.refresh(), 15_000);
    const t = setInterval(() => setNow((n) => n + 1), 1000);
    return () => { clearInterval(r); clearInterval(t); };
  }, [router]);

  async function stop(r: LiveRow) {
    if (!confirm(`${r.name} üçün «${r.examTitle}» imtahanı dayandırılsın? Cavablandırdığı ${r.answered} sual qeydə alınacaq və nəticə yazılacaq.`)) return;
    setBusy(r.id); setMsg("");
    const res = await fetch(`/api/admin/exam-sessions/${r.id}/stop`, { method: "POST" });
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    setMsg(res.ok ? `${r.name}: imtahan dayandırıldı, nəticə ${d.score}/${d.maxScore}` : d.error ?? "Xəta");
    router.refresh();
  }

  if (rows.length === 0) return (
    <div className="card text-center text-gray-500 py-10">Hazırda imtahanda olan tələbə yoxdur</div>
  );

  const passed = Math.floor((Date.now() - loadedAt) / 1000);
  return (
    <div className="space-y-3">
      {msg && <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900">{msg}</div>}
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-2">Tələbə</th>
              <th className="text-left px-4 py-2">İmtahan</th>
              <th className="text-left px-4 py-2">Vəziyyət</th>
              <th className="text-left px-4 py-2">Cavab</th>
              <th className="text-left px-4 py-2">Qalan vaxt</th>
              <th className="text-left px-4 py-2">Çıxış / tab</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const left = r.secondsLeft === null ? null : Math.max(0, r.secondsLeft - passed);
              return (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="px-4 py-2">
                    <div className="font-medium text-gray-900">{r.name}</div>
                    <div className="text-xs text-gray-500">{r.email}{r.group ? ` · ${r.group}` : ""}</div>
                  </td>
                  <td className="px-4 py-2">
                    {r.examTitle}
                    {r.reopened && <span className="ml-1 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">yenidən açılıb</span>}
                    <div className="text-xs text-gray-400">başladı {hm(r.startedAt)}</div>
                  </td>
                  <td className="px-4 py-2">
                    {r.awaySince
                      ? <span className="text-xs font-medium bg-red-100 text-red-700 px-2 py-0.5 rounded-full">Çıxıb · {hm(r.awaySince)}-dən</span>
                      : <span className="text-xs font-medium bg-green-100 text-green-700 px-2 py-0.5 rounded-full">İmtahanda</span>}
                  </td>
                  <td className="px-4 py-2 tabular-nums">{r.answered}/{r.total}</td>
                  <td className={`px-4 py-2 font-mono tabular-nums ${left !== null && left < 300 ? "text-red-600 font-semibold" : ""}`}>
                    {left === null ? "limitsiz" : mmss(left)}
                  </td>
                  <td className="px-4 py-2 text-xs text-gray-600">
                    {r.pageExits}× çıxış · {r.tabSwitches}× tab
                    {(r.fullscreenExits > 0 || r.copyAttempts > 0) && <div>{r.fullscreenExits}× tam ekran · {r.copyAttempts}× kopya</div>}
                    {r.otherDevice > 0 && <div className="font-semibold text-red-700">Başqa cihazdan cəhd: {r.otherDevice}×</div>}
                    {r.startIp && <div className="text-gray-400">IP {r.startIp}</div>}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button onClick={() => stop(r)} disabled={busy === r.id}
                      className="text-xs font-medium px-3 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50">
                      {busy === r.id ? "…" : "Dayandır"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
