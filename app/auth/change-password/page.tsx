"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";

export default function ChangePasswordPage() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (pw.length < 8) { setError("Şifrə ən az 8 simvol olmalıdır"); return; }
    if (pw !== pw2) { setError("Şifrələr eyni deyil"); return; }
    setLoading(true);
    const res = await fetch("/api/user/change-password", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: pw }),
    });
    if (res.ok) { window.location.href = "/dashboard"; return; }
    setLoading(false);
    const d = await res.json().catch(() => ({}));
    setError(d.error ?? "Xəta baş verdi");
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <form onSubmit={submit} className="card max-w-sm w-full space-y-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Yeni şifrə təyin edin</h1>
          <p className="text-sm text-gray-500 mt-1">Admin sizə birdəfəlik şifrə verib. Davam etmək üçün özünüzə yeni şifrə seçin.</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Yeni şifrə</label>
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Yeni şifrə (təkrar)</label>
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
        </div>
        {error && <p className="text-red-600 text-sm">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary w-full">{loading ? "Saxlanılır..." : "Şifrəni saxla"}</button>
        <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className="text-sm text-gray-500 hover:text-gray-700 w-full">Çıxış</button>
      </form>
    </div>
  );
}
