"use client";

import { Suspense, useRef, useState } from "react";
import Captcha, { captchaOn, type CaptchaHandle } from "@/components/Captcha";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import PasswordInput from "@/components/ui/PasswordInput";


const REASONS: Record<string, string> = {
  unconfirmed: "E-poçtunuz hələ təsdiqlənməyib. Poçtunuza göndərilən linkə keçin.",
  pending: "Hesabınız müəllim və ya admin təsdiqini gözləyir.",
  blocked: "Hesabınız bloklanıb. Adminə müraciət edin.",
  captcha: "Robot yoxlamasını keçin və yenidən cəhd edin.",
};
const NOTICES: Record<string, string> = {
  "registered=1": "Qeydiyyat tamamlandı. Hesabınız müəllim və ya admin təsdiqindən sonra açılacaq.",
  "registered=3": "Qeydiyyat tamamlandı. Poçtunuza təsdiq linki göndərdik: əvvəlcə e-poçtu təsdiqləyin.",
  "reset=1": "Şifrəniz yeniləndi. Yeni şifrə ilə daxil olun.",
  "expired=1": "Hesabınızda dəyişiklik oldu (rol, blok və ya silinmə). Yenidən daxil olun.",
};

export default function SignInPage() {
  return <Suspense><SignInForm /></Suspense>;
}

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const notice = Object.entries(NOTICES).find(([k]) => { const [n, v] = k.split("="); return params.get(n) === v; })?.[1];
  const [code, setCode] = useState("");
  const [resent, setResent] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const captcha = useRef<CaptchaHandle>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (captchaOn && !captchaToken) { setError(REASONS.captcha); return; }
    setLoading(true);

    const result = await signIn("credentials", {
      email,
      password,
      captchaToken,
      redirect: false,
    });

    setLoading(false);
    // an answer works once: a new one for the next try
    if (result?.error) captcha.current?.reset();

    if (result?.error) {
      const reason = result.code && REASONS[result.code];
      setCode(result.code ?? "");
      setError(reason || "E-poçt və ya şifrə yanlışdır");
    } else {
      router.push("/dashboard");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 text-sm mb-6">
            ← Ana səhifə
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">Hesaba daxil ol</h1>
          <p className="text-gray-500 mt-1">QA Online Exam Portal</p>
        </div>

        <div className="card">
          {notice && !error && (
            <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg text-sm mb-4">{notice}</div>
          )}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm mb-4">
              {error}
              {code === "unconfirmed" && (
                <div className="mt-2">
                  {resent ? <span className="text-green-700">{resent}</span> : (
                    <button type="button" className="underline font-medium" onClick={async () => {
                      const r = await fetch("/api/register/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
                      const d = await r.json().catch(() => ({}));
                      setResent(r.ok ? d.message : d.error ?? "Xəta");
                    }}>Təsdiq linkini yenidən göndər</button>
                  )}
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                E-poçt
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="email@example.com"
                required
              />
            </div>
            <PasswordInput
              label="Şifrə"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
            <div className="text-right -mt-2">
              <Link href="/auth/forgot" className="text-sm text-blue-600 hover:underline">Şifrəni unutmusunuz?</Link>
            </div>
            <Captcha ref={captcha} onToken={setCaptchaToken} />
            <button
              type="submit"
              disabled={loading || (captchaOn && !captchaToken)}
              className="btn-primary w-full py-2.5 text-base"
            >
              {loading ? "Yüklənir..." : "Daxil ol"}
            </button>
          </form>

        </div>

        <p className="text-center text-gray-500 text-sm mt-4">
          Hesabın yoxdur?{" "}
          <Link href="/auth/register" className="text-blue-600 hover:underline font-medium">
            Qeydiyyat
          </Link>
        </p>
      </div>
    </div>
  );
}
