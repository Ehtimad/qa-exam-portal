"use client";

import { useState, useEffect, useRef } from "react";
import Captcha, { captchaOn, type CaptchaHandle } from "@/components/Captcha";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PasswordInput from "@/components/ui/PasswordInput";

interface Group { id: string; name: string; }
interface Teacher { id: string; name: string; email: string; }

type RegRole = "student" | "teacher" | "other";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "", groupId: "", teacherId: "" });
  const [regRole, setRegRole] = useState<RegRole>("student");
  const [groups, setGroups] = useState<Group[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const captcha = useRef<CaptchaHandle>(null);

  useEffect(() => {
    fetch("/api/groups").then((r) => r.json()).then(setGroups).catch(() => {});
    fetch("/api/teachers").then((r) => r.json()).then(setTeachers).catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) { setError("Şifrələr uyğun deyil"); return; }
    if (form.password.length < 6) { setError("Şifrə ən az 6 simvol olmalıdır"); return; }
    if (regRole !== "teacher" && !form.groupId) { setError("Qrup seçin"); return; }
    if (regRole === "student" && !form.teacherId) { setError("Müəllim seçin"); return; }
    if (captchaOn && !captchaToken) { setError("Robot yoxlamasını keçin"); return; }

    setLoading(true);
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        email: form.email,
        password: form.password,
        groupId: form.groupId || null,
        teacherId: regRole === "student" ? (form.teacherId || null) : null,
        isStudent: regRole === "student",
        role: regRole === "teacher" ? "teacher" : "student",
        captchaToken,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) { setError(data.error ?? "Qeydiyyat xətası"); captcha.current?.reset(); }
    else {
      const pending = regRole === "student" || regRole === "teacher";
      router.push(data.requiresConfirmation ? "/auth/signin?registered=3" : pending ? "/auth/signin?registered=1" : "/auth/signin?registered=2");
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 text-sm mb-6">← Ana səhifə</Link>
          <h1 className="text-2xl font-bold text-gray-900">Yeni hesab yarat</h1>
          <p className="text-gray-500 mt-1">QA Online Exam Portal</p>
        </div>

        <div className="card">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm mb-4">{error}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Role selector */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Hesab növü</p>
              <div className="grid grid-cols-3 gap-2">
                {(["student", "teacher", "other"] as RegRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { setRegRole(r); setForm((f) => ({ ...f, teacherId: "", groupId: "" })); }}
                    className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                      regRole === r
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-gray-300 bg-white text-gray-700 hover:border-blue-400"
                    }`}
                  >
                    {r === "student" ? "Tələbə" : r === "teacher" ? "Müəllim" : "Digər"}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-500 mt-1.5">
                {regRole === "student" && "Müəllim/admin təsdiqi tələb olunur"}
                {regRole === "teacher" && "Admin təsdiqi tələb olunur"}
                {regRole === "other" && "Dərhal daxil ola bilərsən"}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Ad Soyad</label>
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-field" placeholder="Əli Əliyev" required />
            </div>

            {regRole !== "teacher" && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Qrup</label>
                <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                  className="input-field" required>
                  <option value="">— Qrup seçin —</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
            )}

            {regRole === "student" && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Müəllim <span className="text-red-500">*</span>
                </label>
                <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                  className="input-field" required>
                  <option value="">— Müəllim seçin —</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                {teachers.length === 0 && (
                  <p className="text-xs text-amber-600 mt-1">Müəllim tapılmadı — admin ilə əlaqə saxlayın</p>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">E-poçt</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field" placeholder="email@example.com" required />
            </div>

            <PasswordInput label="Şifrə" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Ən az 6 simvol" required />
            <PasswordInput label="Şifrəni təsdiqlə" value={form.confirm}
              onChange={(e) => setForm({ ...form, confirm: e.target.value })}
              placeholder="Şifrəni təkrar daxil et" required />

            <Captcha ref={captcha} onToken={setCaptchaToken} />
            <button type="submit" disabled={loading || (captchaOn && !captchaToken)} className="btn-primary w-full py-2.5 text-base">
              {loading ? "Qeydiyyat..." : "Qeydiyyatdan keç"}
            </button>
          </form>
        </div>

        <div className="text-center mt-4 space-y-2">
          {(regRole === "student" || regRole === "teacher") && (
            <p className="text-amber-700 text-sm bg-amber-50 border border-amber-200 rounded-lg px-4 py-2">
              {regRole === "student"
                ? "Qeydiyyatdan sonra müəllim və ya admin tərəfindən təsdiq gözlənilir"
                : "Qeydiyyatdan sonra admin tərəfindən təsdiq gözlənilir"}
            </p>
          )}
          <p className="text-gray-500 text-sm">
            Artıq hesabın var?{" "}
            <Link href="/auth/signin" className="text-blue-600 hover:underline font-medium">Daxil ol</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
