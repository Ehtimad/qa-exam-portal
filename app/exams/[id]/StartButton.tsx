"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function StartButton({ examId }: { examId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start() {
    if (!confirm("İmtahana başlayırsınız? Vaxt dərhal sayılmağa başlayacaq və dayandırmaq olmayacaq.")) return;
    setBusy(true); setError("");
    const res = await fetch(`/api/gexam/${examId}/start`, { method: "POST" });
    if (res.ok || res.status === 409) { router.refresh(); return; }
    const d = await res.json().catch(() => ({}));
    setError(d.error ?? "Xəta baş verdi");
    setBusy(false);
  }
  return (
    <div>
      <button onClick={start} disabled={busy} className="btn-primary px-8 py-3 text-base">{busy ? "Başlayır…" : "Başla"}</button>
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
    </div>
  );
}
