"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface Group { id: string; name: string; }

interface Props {
  initialName: string;
  initialGroupId: string;
  email: string;
}

export default function ProfileForm({ initialName, initialGroupId, email, canChangeGroup = false }: Props & { canChangeGroup?: boolean }) {
  const [name, setName] = useState(initialName);
  const [groupId, setGroupId] = useState(initialGroupId);
  const [groups, setGroups] = useState<Group[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetch("/api/groups").then((r) => r.json()).then(setGroups).catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!groupId) { setError("Qrup seçin"); return; }

    if (newPassword && newPassword !== confirmPassword) {
      setError("Yeni şifrələr uyğun gəlmir");
      return;
    }

    setLoading(true);
    const res = await fetch("/api/user/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        groupId,
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      }),
    });
    setLoading(false);

    if (res.ok) {
      setSuccess("Məlumatlar uğurla yeniləndi. Qrup dəyişibsə, imtahan yenidən başlayacaq.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } else {
      const d = await res.json();
      setError(d.error ?? "Xəta baş verdi");
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center gap-6">
          <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">← Kabinet</Link>
          <span className="font-semibold text-gray-900">Məlumatlarım</span>
        </div>
      </nav>

      <div className="max-w-2xl mx-auto px-4 py-8">
        <form onSubmit={handleSubmit} className="card space-y-5">
          <h1 className="text-xl font-bold text-gray-900 mb-2">Şəxsi məlumatlar</h1>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Ad Soyad</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Qrup</label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              required
              disabled={!!initialGroupId && !canChangeGroup}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">— Qrup seçin —</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            {!!initialGroupId && !canChangeGroup && <p className="text-xs text-gray-400 mt-1">Qrupu yalnız admin dəyişə bilər.</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">E-poçt</label>
            <input
              type="email"
              value={email}
              disabled
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-500 cursor-not-allowed"
            />
            <p className="text-xs text-gray-400 mt-1">E-poçt ünvanı dəyişdirilə bilməz</p>
          </div>

          <hr className="border-gray-100" />
          <h2 className="text-sm font-semibold text-gray-700">Şifrəni dəyiş (istəyə bağlı)</h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Cari şifrə</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Şifrəni dəyişmək istəmirsinizsə boş buraxın"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Yeni şifrə</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={6}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Yeni şifrəni təkrar daxil edin</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {error && <p className="text-red-600 text-sm bg-red-50 px-3 py-2 rounded-lg">{error}</p>}
          {success && <p className="text-green-600 text-sm bg-green-50 px-3 py-2 rounded-lg">{success}</p>}

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Saxlanılır..." : "Saxla"}
          </button>
        </form>
      </div>
    </div>
  );
}
