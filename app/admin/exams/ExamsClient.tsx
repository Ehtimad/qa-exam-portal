"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import MultiSelect from "@/components/MultiSelect";
import Link from "next/link";

interface Group { id: string; name: string; }

interface Exam {
  id: string;
  title: string;
  groupId: string | null;
  groupName: string | null;
  timeLimitMinutes: number | null;
  isActive: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  balanceDifficulty?: boolean;
  questionCount: number;      // questions attached
  drawCount?: number | null;  // questions each student gets; null = all
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  kind?: string;
  createdAt: Date | string;
  /** live questions of the exam per category */
  categoryCounts?: Record<string, number>;
  /** only these students may take it (empty = the whole group) */
  targetUsers?: string[];
  /** pass mark in percent (null = the default 70) */
  passPct?: number | null;
}

interface Student { id: string; name: string | null; email: string; groupId: string | null }

// <input type="datetime-local"> works in the browser's local time
function toLocalInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const x = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

function fmtLocal(d: Date | string): string {
  return new Date(d).toLocaleString("az-AZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const EMPTY_FORM = {
  title: "", groupId: "", timeLimitMinutes: "" as string | number, drawCount: "" as string | number, startsAt: "", endsAt: "", isActive: false,
  shuffleQuestions: true, shuffleOptions: true, balanceDifficulty: false,
  categories: [] as string[],
  targetUsers: [] as string[],
  passPct: 70 as string | number,
};

export default function ExamsClient({ initialExams, groups, categories = [], students = [] }: { initialExams: Exam[]; groups: Group[]; categories?: { name: string; total: number }[]; students?: Student[] }) {
  const router = useRouter();
  const [exams, setExams] = useState(initialExams);
  // take the fresh list after router.refresh() (useState keeps only the first one)
  useEffect(() => { setExams(initialExams); }, [initialExams]);
  const [editExam, setEditExam] = useState<Exam | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  function openEdit(e: Exam) {
    setEditExam(e);
    setForm({
      title: e.title,
      groupId: e.groupId ?? "",
      timeLimitMinutes: e.timeLimitMinutes ?? "",
      drawCount: e.drawCount ?? "",
      startsAt: toLocalInput(e.startsAt),
      endsAt: toLocalInput(e.endsAt),
      // a category counts as chosen when all its questions are in the exam
      categories: categories.filter((c) => c.total > 0 && (e.categoryCounts?.[c.name] ?? 0) >= c.total).map((c) => c.name),
      targetUsers: e.targetUsers ?? [],
      passPct: e.passPct ?? 70,
      isActive: e.isActive,
      shuffleQuestions: e.shuffleQuestions,
      shuffleOptions: e.shuffleOptions,
      balanceDifficulty: !!e.balanceDifficulty,
    });
    setError("");
  }

  function openAdd() {
    setEditExam(null);
    setForm(EMPTY_FORM);
    setShowAdd(true);
    setError("");
  }

  async function handleSave() {
    if (!form.title.trim()) { setError("Başlıq daxil edin"); return; }
    setSaving(true);
    setError("");
    // New exams are always classic; an empty one can be turned into a graded exam on its questions page.
    if (form.startsAt && form.endsAt && new Date(form.endsAt) <= new Date(form.startsAt)) {
      setSaving(false); setError("Bitmə vaxtı başlamadan sonra olmalıdır"); return;
    }
    const pass = Number(form.passPct);
    if (!Number.isInteger(pass) || pass < 1 || pass > 100) { setSaving(false); setError("Keçid faizi 1 ilə 100 arasında tam ədəd olmalıdır"); return; }
    const { drawCount, startsAt, endsAt, categories: picked, targetUsers, passPct: _pass, ...rest } = form;
    const wasFull = editExam ? categories.filter((c) => c.total > 0 && (editExam.categoryCounts?.[c.name] ?? 0) >= c.total).map((c) => c.name) : [];
    const addCategories = picked.filter((c) => !wasFull.includes(c));
    const removeCategories = wasFull.filter((c) => !picked.includes(c));
    const payload = {
      ...rest,
      groupId: form.groupId || null,
      timeLimitMinutes: form.timeLimitMinutes ? parseInt(String(form.timeLimitMinutes)) : null,
      passPct: pass,
      ...(editExam?.kind === "graded" ? {} : {
        questionCount: drawCount ? parseInt(String(drawCount)) : null,
        // the browser's local time (Baku for the teacher) sent as an exact instant
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        addCategories, removeCategories,
        // only students of the chosen group count (the group may have been changed)
        targetUsers: targetUsers.filter((id) => !form.groupId || students.find((s) => s.id === id)?.groupId === form.groupId),
      }),
    };

    const url = editExam ? `/api/admin/exams/${editExam.id}` : "/api/admin/exams";
    const method = editExam ? "PUT" : "POST";

    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    setSaving(false);

    if (res.ok) {
      router.refresh();
      setEditExam(null);
      setShowAdd(false);
    } else {
      const d = await res.json();
      setError(d.error ?? "Xəta baş verdi");
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Bu imtahanı silmək istədiyinizə əminsiniz?")) return;
    await fetch(`/api/admin/exams/${id}`, { method: "DELETE" });
    setExams((prev) => prev.filter((e) => e.id !== id));
  }

  async function toggleActive(exam: Exam) {
    setTogglingId(exam.id);
    await fetch(`/api/admin/exams/${exam.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !exam.isActive }),
    });
    setExams((prev) => prev.map((e) => e.id === exam.id ? { ...e, isActive: !e.isActive } : e));
    setTogglingId(null);
  }

  const showForm = showAdd || editExam !== null;

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">İmtahanlar</h1>
          <p className="text-sm text-gray-500 mt-1">{exams.length} imtahan</p>
        </div>
        <button onClick={openAdd} className="btn-primary text-sm">+ İmtahan Əlavə Et</button>
      </div>

      <div className="card overflow-hidden">
        {exams.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-8">Hələ heç bir imtahan yoxdur</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-3 py-3 text-gray-500 font-medium">Başlıq</th>
                  <th className="text-left px-3 py-3 text-gray-500 font-medium">Qrup</th>
                  <th className="text-left px-3 py-3 text-gray-500 font-medium">Vaxt</th>
                  <th className="text-left px-3 py-3 text-gray-500 font-medium">Suallar</th>
                  <th className="text-left px-3 py-3 text-gray-500 font-medium">Status</th>
                  <th className="text-right px-3 py-3 text-gray-500 font-medium">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((e) => (
                  <tr key={e.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-3 py-3 font-medium text-gray-900">
                      {e.title}
                      {e.kind !== "graded" && (e.startsAt || e.endsAt) && (
                        <div className="text-[11px] font-normal text-gray-500 mt-0.5" suppressHydrationWarning>
                          {e.startsAt ? `${fmtLocal(e.startsAt)}` : "…"} → {e.endsAt ? fmtLocal(e.endsAt) : "…"}
                        </div>
                      )}
                      {e.kind === "graded" && <span className="ml-2 text-[11px] font-medium bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">Fərdi icazə · açıq suallar</span>}
                    </td>
                    <td className="px-3 py-3 text-gray-500">{e.kind === "graded" ? "Seçilmiş tələbələr" : (e.groupName ?? "Bütün qruplar")}
                      {e.kind !== "graded" && (e.targetUsers?.length ?? 0) > 0 && (
                        <span className="block text-xs text-purple-700" title={(e.targetUsers ?? []).map((id) => { const s = students.find((x) => x.id === id); return s?.name || s?.email || ""; }).join(", ")}>
                          {e.targetUsers!.length} tələbəyə
                        </span>
                      )}</td>
                    <td className="px-3 py-3 text-gray-500">
                      {e.timeLimitMinutes ? `${e.timeLimitMinutes} dəq` : "Limitsiz"}
                      {e.kind !== "graded" && <span className="block text-xs text-gray-400">keçid {e.passPct ?? 70}%</span>}
                    </td>
                    <td className="px-3 py-3 text-gray-500">
                      {e.drawCount && e.kind !== "graded" ? `${Math.min(e.drawCount, e.questionCount)} / ${e.questionCount} sual` : `${e.questionCount} sual`}
                      {e.kind !== "graded" && e.categoryCounts && Object.keys(e.categoryCounts).length > 0 && (
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          {Object.entries(e.categoryCounts).map(([k, n]) => `${k} ${n}`).join(" · ")}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <button onClick={() => toggleActive(e)} disabled={togglingId === e.id}
                        className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                          e.isActive ? "bg-green-100 text-green-700 hover:bg-green-200" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}>
                        {togglingId === e.id ? "..." : e.isActive ? "Aktiv" : "Deaktiv"}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link href={e.kind === "graded" ? `/admin/exams/${e.id}/graded` : `/admin/exams/${e.id}`}
                          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium px-2 py-1 rounded hover:bg-indigo-50">
                          {e.kind === "graded" ? "Suallar · Giriş · Nəticələr" : "Suallar"}
                        </Link>
                        <button onClick={() => openEdit(e)}
                          className="text-xs text-blue-600 hover:text-blue-800 font-medium px-2 py-1 rounded hover:bg-blue-50">
                          Redaktə
                        </button>
                        <button onClick={() => handleDelete(e.id)}
                          className="text-xs text-red-600 hover:text-red-800 font-medium px-2 py-1 rounded hover:bg-red-50">
                          Sil
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <h2 className="text-lg font-semibold text-gray-900 mb-5">
              {editExam ? "İmtahanı redaktə et" : "Yeni imtahan"}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Başlıq</label>
                <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>
              {editExam?.kind !== "graded" && <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Qrup <span className="text-gray-400">(boş = hamıya)</span></label>
                <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
                  <option value="">— Bütün qruplar —</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>}
              {editExam?.kind !== "graded" && <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tələbələr <span className="text-gray-400">(boş = {form.groupId ? "bütün qrup" : "hamı"})</span></label>
                <MultiSelect
                  placeholder={form.groupId ? "Bütün qrup" : "Hamı"}
                  value={form.targetUsers}
                  onChange={(v) => setForm({ ...form, targetUsers: v })}
                  options={students
                    .filter((s) => !form.groupId || s.groupId === form.groupId)
                    .map((s) => ({ value: s.id, label: s.name || s.email, note: form.groupId ? undefined : groups.find((g) => g.id === s.groupId)?.name }))}
                />
                <p className="text-xs text-gray-500 mt-1">Tələbə seçsəniz, imtahanı yalnız onlar görəcək (məsələn, qrupdan 1 nəfərə ayrıca imtahan).</p>
              </div>}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Keçid faizi (%)</label>
                <input type="number" min={1} max={100} value={form.passPct}
                  onChange={(e) => setForm({ ...form, passPct: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                <p className="text-xs text-gray-500 mt-1">Bu faizdən yuxarı nəticə «Keçdi» sayılır və sertifikat verilir. Dəyişsəniz, bu imtahanın köhnə nəticələri də yeni faizlə göstərilir.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Vaxt limiti (dəqiqə, boş = limitsiz)</label>
                <input type="number" min={1} value={form.timeLimitMinutes}
                  onChange={(e) => setForm({ ...form, timeLimitMinutes: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>
              {editExam?.kind !== "graded" && categories.length > 0 && <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Suallar hansı qrupdan götürülsün</label>
                <MultiSelect
                  placeholder="Qrup seçin (ISTQB, Automation…)"
                  value={form.categories}
                  onChange={(v) => setForm({ ...form, categories: v })}
                  options={categories.map((c) => {
                    const inExam = editExam?.categoryCounts?.[c.name] ?? 0;
                    return {
                      value: c.name,
                      label: `${c.name} (${c.total})`,
                      note: !form.categories.includes(c.name) && inExam > 0 ? `imtahanda ${inExam}` : undefined,
                    };
                  })}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Seçilən qrupun bütün sualları imtahana düşür. Seçimi götürsəniz, o qrupun sualları imtahandan çıxır. Tək-tək sual seçmək üçün «Suallar» düyməsindən istifadə edin.
                </p>
              </div>}
              {editExam?.kind !== "graded" && <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Hər tələbəyə düşən sual sayı (boş = hamısı)</label>
                <input type="number" min={1} value={form.drawCount}
                  onChange={(e) => setForm({ ...form, drawCount: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                <p className="text-xs text-gray-500 mt-1">
                  Hər oxşar qrupdan bir sual seçilir, iki oxşar sual eyni tələbəyə düşmür. Bal həmişə 100 üzərindən hesablanır.
                </p>
              </div>}
              {editExam?.kind !== "graded" && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Başlama (boş = dərhal)</label>
                  <input type="datetime-local" value={form.startsAt}
                    onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Bitmə (boş = limitsiz)</label>
                  <input type="datetime-local" value={form.endsAt}
                    onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                </div>
                <p className="sm:col-span-2 text-xs text-gray-500 -mt-1">
                  Tələbə imtahana yalnız bu aralıqda başlaya bilər. Bir qrupa bir neçə imtahan qoymaq olar, hər tələbə hər imtahanı bir dəfə verir.
                </p>
              </div>}
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className="rounded" />
                  Aktiv
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={form.shuffleQuestions} onChange={(e) => setForm({ ...form, shuffleQuestions: e.target.checked })}
                    className="rounded" />
                  Sualları qarışdır
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={form.shuffleOptions} onChange={(e) => setForm({ ...form, shuffleOptions: e.target.checked })}
                    className="rounded" />
                  Variantları qarışdır
                </label>
                {editExam?.kind !== "graded" && (
                  <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={form.balanceDifficulty} onChange={(e) => setForm({ ...form, balanceDifficulty: e.target.checked })}
                      className="rounded mt-0.5" />
                    <span>Çətinliyə görə bərabər payla
                      <span className="block text-xs text-gray-400">Hər tələbəyə eyni sayda asan, orta və çətin sual düşür (məs. 10 sualda 3 asan, 4 orta, 3 çətin). «Hər tələbəyə düşən sual sayı» yazılanda işləyir.</span>
                    </span>
                  </label>
                )}
              </div>
              {error && <p className="text-red-600 text-sm">{error}</p>}
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={handleSave} disabled={saving} className="btn-primary flex-1">
                {saving ? "Saxlanılır..." : "Saxla"}
              </button>
              <button onClick={() => { setEditExam(null); setShowAdd(false); }} className="btn-secondary flex-1">Ləğv et</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
