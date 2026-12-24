"use client";

import { useRef, useState } from "react";
import Captcha, { captchaOn, type CaptchaHandle } from "@/components/Captcha";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const captcha = useRef<CaptchaHandle>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = await fetch("/api/password/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, captchaToken }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: d.message } : { ok: false, text: d.error ?? "Xəta" });
    if (!res.ok) captcha.current?.reset();
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <Link href="/auth/signin" className="inline-flex items-center text-blue-600 hover:text-blue-700 text-sm mb-6">← Girişə qayıt</Link>
          <h1 className="text-2xl font-bold text-gray-900">Şifrəni unutmusunuz?</h1>
          <p className="text-gray-500 mt-1">E-poçtunuzu yazın: şifrəni sıfırlamaq üçün link göndərəcəyik.</p>
        </div>
        <div className="card">
          {msg && <div className={`px-4 py-3 rounded-lg text-sm mb-4 border ${msg.ok ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-700"}`}>{msg.text}</div>}
          {!msg?.ok && (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">E-poçt</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" placeholder="email@example.com" required />
              </div>
              <Captcha ref={captcha} onToken={setCaptchaToken} />
              <button type="submit" disabled={busy || (captchaOn && !captchaToken)} className="btn-primary w-full py-2.5">{busy ? "Göndərilir..." : "Link göndər"}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
