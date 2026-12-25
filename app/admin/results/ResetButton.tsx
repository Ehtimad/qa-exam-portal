"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ResetAttemptButton({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleReset() {
    if (!confirm("Bu imtahan nəticəsini silmək istədiyinizə əminsiniz? Tələbə yenidən iştirak edə biləcək.")) return;
    setLoading(true);
    await fetch(`/api/admin/results/${attemptId}`, { method: "DELETE" });
    router.push("/admin/results");
    router.refresh();
  }

  return (
    <button
      onClick={handleReset}
      disabled={loading}
      className="text-sm text-red-600 hover:text-red-800 font-medium px-3 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 transition-colors"
    >
      {loading ? "Silinir..." : "Nəticəni sil"}
    </button>
  );
}

export function ResetButton({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleReset() {
    if (!confirm("Bu imtahan nəticəsini silmək istədiyinizə əminsiniz? Tələbə yenidən iştirak edə biləcək.")) return;
    setLoading(true);
    await fetch(`/api/admin/results/${attemptId}`, { method: "DELETE" });
    setLoading(false);
    router.refresh();
  }

  return (
    <button
      onClick={handleReset}
      disabled={loading}
      className="text-xs text-red-600 hover:text-red-800 font-medium px-2 py-1 rounded hover:bg-red-50"
    >
      {loading ? "Silinir..." : "Sil"}
    </button>
  );
}

/** Open a handed-in exam again for a few minutes; the student hands it in again and this result is updated. */
export function ReopenAttemptButton({ attemptId, openUntil }: { attemptId: string; openUntil: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState("10");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  if (openUntil) {
    return <span className="text-xs font-medium text-amber-800 bg-amber-100 px-2 py-1.5 rounded-lg">
      Yenidən açıqdır · {new Date(openUntil).toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" })}-dək
    </span>;
  }

  async function submit() {
    const m = parseInt(minutes, 10);
    if (!(m >= 1 && m <= 600)) { setMsg("1 ilə 600 dəqiqə arası"); return; }
    setLoading(true); setMsg("");
    const res = await fetch(`/api/admin/results/${attemptId}/reopen`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minutes: m }),
    });
    const d = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) { setMsg(d.error ?? "Xəta"); return; }
    setOpen(false);
    router.refresh();
  }

  if (!open) return (
    <button onClick={() => setOpen(true)}
      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100">
      Yenidən aç
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)}
        aria-label="Əlavə vaxt (dəqiqə)" className="w-16 border border-gray-300 rounded-lg px-2 py-1 text-xs" />
      <span className="text-xs text-gray-500">dəq</span>
      <button onClick={submit} disabled={loading} className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50">
        {loading ? "…" : "Aç"}
      </button>
      <button onClick={() => setOpen(false)} className="px-2 py-1.5 text-xs text-gray-500">Ləğv</button>
      {msg && <span className="text-xs text-red-600 w-full text-right">{msg}</span>}
    </div>
  );
}
