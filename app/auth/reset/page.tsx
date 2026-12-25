"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import PasswordInput from "@/components/ui/PasswordInput";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError("Şifrə ən az 8 simvol olmalıdır"); return; }
    if (password !== confirm) { setError("Şifrələr uyğun deyil"); return; }
    setBusy(true); setError("");
    const res = await fetch("/api/password/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(d.error ?? "Xəta"); return; }
    router.push("/auth/signin?reset=1");
  }

  if (!token) return <p className="text-sm text-red-700">Link natamamdır. <Link href="/auth/forgot" className="text-blue-600 underline">Yeni link istəyin</Link>.</p>;
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}{error.includes("Link") && <> <Link href="/auth/forgot" className="underline">Yeni link</Link></>}</div>}
      <PasswordInput label="Yeni şifrə" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
      <PasswordInput label="Yeni şifrə (təkrar)" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" required />
      <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">{busy ? "Saxlanılır..." : "Şifrəni saxla"}</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Yeni şifrə təyin edin</h1>
        </div>
        <div className="card"><Suspense><ResetForm /></Suspense></div>
      </div>
    </div>
  );
}
