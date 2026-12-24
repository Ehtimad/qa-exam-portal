"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Row = { row: number; name: string; email: string; group: string | null; status: "ok" | "error"; error?: string; password?: string; generated?: boolean };

const TEMPLATE = "Ad Soyad,E-poçt,Qrup,Şifrə\nNümunə Tələbə,numune@example.com,Qrup adı,\n";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csv = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

export default function ImportStudents({ groups, teacherMode = false }: { groups: { id: string; name: string }[]; teacherMode?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [done, setDone] = useState(false);

  function reset() { setFile(null); setRows(null); setDone(false); setError(""); }

  async function send(mode: "check" | "import") {
    if (!file) { setError("Fayl seçin"); return; }
    setBusy(true); setError("");
    const fd = new FormData();
    fd.append("file", file); fd.append("mode", mode);
    if (groupId) fd.append("groupId", groupId);
    const res = await fetch("/api/admin/users/import", { method: "POST", body: fd });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(d.error ?? "Xəta"); return; }
    setRows(d.rows);
    if (mode === "import") { setDone(true); router.refresh(); }
  }

  const ok = rows?.filter((r) => r.status === "ok") ?? [];
  const bad = rows?.filter((r) => r.status === "error") ?? [];

  return (
    <>
      <button onClick={() => { reset(); setOpen(true); }} className="btn-secondary text-sm">⬆ Excel-dən idxal</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Tələbələri Excel-dən idxal et</h2>
                <p className="text-sm text-gray-500 mt-1">
                  Sütunlar: <b>Ad Soyad</b>, <b>E-poçt</b>, <b>Qrup</b>, <b>Şifrə</b> (boş = avtomatik){teacherMode ? "" : <>, <b>Müəllim e-poçtu</b></>}.
                  Şifrə birdəfəlikdir: tələbə ilk girişdə dəyişir.
                </p>
              </div>
              <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
            </div>

            {!done && (
              <div className="space-y-3">
                <button onClick={() => download("telebe-shablon.csv", TEMPLATE)} className="text-sm text-blue-600 hover:text-blue-800">Şablonu yüklə (.csv)</button>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRows(null); }}
                  className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-blue-700" />
                <label className="block text-sm">
                  <span className="text-gray-700">Qrup sütunu boş olanlar üçün qrup</span>
                  <select value={groupId} onChange={(e) => { setGroupId(e.target.value); setRows(null); }} className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
                    <option value="">— Seçilməyib —</option>
                    {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </label>
              </div>
            )}

            {error && <p className="text-red-600 text-sm mt-3">{error}</p>}

            {rows && (
              <div className="mt-4">
                <p className="text-sm mb-2">
                  {done ? <span className="text-green-700 font-medium">{ok.length} tələbə yaradıldı.</span> : <span className="text-gray-700">{ok.length} sətir hazırdır.</span>}
                  {bad.length > 0 && <span className="text-red-600"> {bad.length} sətirdə xəta var{done ? " (yaradılmadı)" : ""}.</span>}
                </p>
                <div className="border border-gray-200 rounded-lg overflow-x-auto max-h-72">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 sticky top-0"><tr>
                      <th className="text-left px-2 py-1.5">Sətir</th><th className="text-left px-2 py-1.5">Ad Soyad</th><th className="text-left px-2 py-1.5">E-poçt</th>
                      <th className="text-left px-2 py-1.5">Qrup</th><th className="text-left px-2 py-1.5">{done ? "Şifrə" : "Vəziyyət"}</th>
                    </tr></thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.row} className={`border-t border-gray-100 ${r.status === "error" ? "bg-red-50" : ""}`}>
                          <td className="px-2 py-1">{r.row}</td><td className="px-2 py-1">{r.name}</td><td className="px-2 py-1">{r.email}</td>
                          <td className="px-2 py-1">{r.group ?? "–"}</td>
                          <td className="px-2 py-1">{r.status === "error" ? <span className="text-red-600">{r.error}</span> : done ? <code>{r.password}</code> : <span className="text-green-700">✓{r.generated ? " (şifrə avtomatik)" : ""}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 mt-5">
              {!done && <button onClick={() => send("check")} disabled={busy || !file} className="btn-secondary">{busy ? "Yoxlanılır..." : "Yoxla"}</button>}
              {!done && rows && ok.length > 0 && (
                <button onClick={() => send("import")} disabled={busy} className="btn-primary">{busy ? "Yaradılır..." : `${ok.length} tələbəni yarat`}</button>
              )}
              {done && ok.length > 0 && (
                <button onClick={() => download("telebe-sifreleri.csv", "Ad Soyad,E-poçt,Qrup,Şifrə\n" + ok.map((r) => [r.name, r.email, r.group ?? "", r.password ?? ""].map(csv).join(",")).join("\n"))}
                  className="btn-primary">Şifrələri yüklə (.csv)</button>
              )}
              <button onClick={() => setOpen(false)} className="btn-secondary">Bağla</button>
            </div>
            {done && <p className="text-xs text-amber-700 mt-3">Şifrələr yalnız indi görünür. Pəncərəni bağlamazdan əvvəl faylı yükləyin.</p>}
          </div>
        </div>
      )}
    </>
  );
}
