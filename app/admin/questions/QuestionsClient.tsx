"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";

interface Question {
  id: number;
  text: string;
  type: string;
  options: string[];
  correctAnswers: number[];
  points: number;
  imageUrl?: string | null;
  explanation?: string | null;
  teacherId?: string | null;
  category?: string | null;
  similarGroup?: string | null;
}

// Suggested categories; any new name typed in the form also works.
const BASE_CATEGORIES = ["ISTQB", "Automation"];

interface Teacher { id: string; name: string; }

interface ExamOption { id: string; name: string; assigned: boolean; }

interface FormState {
  text: string;
  type: "single" | "multiple";
  points: number;
  options: string[];
  correctAnswers: number[];
  imageUrl: string;
  explanation: string;
  category: string;
  similarGroup: string;
}

const EMPTY_FORM: FormState = {
  text: "", type: "single", points: 5,
  options: ["", "", "", ""], correctAnswers: [], imageUrl: "", explanation: "", category: "ISTQB", similarGroup: "",
};

// Inline dropdown multi-select (no absolute positioning — expands in-flow to avoid z-index issues inside modals)
function ExamMultiSelect({ options, onChange, loading }: {
  options: ExamOption[];
  onChange: (updated: ExamOption[]) => void;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.filter((e) => e.assigned);

  return (
    <div>
      <button
        type="button"
        onClick={() => !loading && setOpen((o) => !o)}
        disabled={loading}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm flex items-center justify-between hover:border-blue-400 transition-colors focus:outline-none"
      >
        <span className={loading ? "text-gray-400" : selected.length ? "text-gray-700" : "text-gray-400"}>
          {loading ? "Yüklənir..." : selected.length ? `${selected.length} imtahan seçildi` : "İmtahan seç..."}
        </span>
        <svg className={`w-4 h-4 text-gray-400 transition-transform flex-shrink-0 ${open ? "rotate-180" : ""}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="w-full mt-1 border border-gray-200 rounded-lg bg-white shadow-sm max-h-44 overflow-y-auto">
          {options.length === 0 ? (
            <p className="text-sm text-gray-400 px-3 py-3 text-center">İmtahan tapılmadı. Əvvəlcə imtahan yaradın.</p>
          ) : (
            options.map((e) => (
              <label key={e.id}
                className="flex items-center gap-3 px-3 py-2.5 hover:bg-blue-50 cursor-pointer border-b border-gray-50 last:border-0">
                <input type="checkbox" checked={e.assigned}
                  onChange={(ev) => onChange(options.map((x) => x.id === e.id ? { ...x, assigned: ev.target.checked } : x))}
                  className="w-4 h-4 accent-blue-600 flex-shrink-0" />
                <span className="text-sm text-gray-800">{e.name}</span>
              </label>
            ))
          )}
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {selected.map((e) => (
            <span key={e.id}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
              {e.name}
              <button type="button"
                onClick={() => onChange(options.map((x) => x.id === e.id ? { ...x, assigned: false } : x))}
                className="hover:text-blue-900 ml-0.5 font-bold leading-none">×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function QuestionsClient({
  initialQuestions,
  isAdmin = false,
  teachers = [],
  initialSearch = "",
}: {
  initialQuestions: Question[];
  isAdmin?: boolean;
  teachers?: Teacher[];
  initialSearch?: string;
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState(initialQuestions);
  // take the fresh list after router.refresh() (useState keeps only the first one)
  useEffect(() => { setQuestions(initialQuestions); }, [initialQuestions]);
  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [editQ, setEditQ] = useState<Question | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formTeacherId, setFormTeacherId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Exam multi-select inside Add/Edit modal
  const [formExamOptions, setFormExamOptions] = useState<ExamOption[]>([]);
  const [formExamLoading, setFormExamLoading] = useState(false);

  // Bulk row selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkExamOptions, setBulkExamOptions] = useState<ExamOption[]>([]);
  const [bulkExamOpen, setBulkExamOpen] = useState(false);
  const [bulkExamLoading, setBulkExamLoading] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);

  // Bulk teacher assign
  const [bulkTeacherOpen, setBulkTeacherOpen] = useState(false);
  const [bulkTeacherId, setBulkTeacherId] = useState<string>("");
  const [bulkTeacherSaving, setBulkTeacherSaving] = useState(false);

  // Bulk category change
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkCategorySaving, setBulkCategorySaving] = useState(false);

  // Pagination
  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);

  const categoryOf = (q: Question) => q.category || "ISTQB";
  const categories = Array.from(new Set([...BASE_CATEGORIES, ...questions.map(categoryOf)]));
  const countByCategory = (c: string) => questions.filter((q) => categoryOf(q) === c).length;

  const filtered = questions.filter((q) =>
    (!search || q.text.toLowerCase().includes(search.toLowerCase()) || `#${q.id}` === search.trim()) &&
    (!categoryFilter || categoryOf(q) === categoryFilter)
  );
  const totalPages = Math.ceil(filtered.length / pageSize);
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const allPageSelected = paginated.length > 0 && paginated.every((q) => selectedIds.has(q.id));

  async function loadExamsForQuestion(qId: number) {
    setFormExamOptions([]);
    setFormExamLoading(true);
    const res = await fetch(`/api/admin/questions/${qId}/exams`);
    if (res.ok) {
      const data = await res.json() as { id: string; title: string; assigned: boolean }[];
      setFormExamOptions(data.map((e) => ({ id: e.id, name: e.title, assigned: e.assigned })));
    }
    setFormExamLoading(false);
  }

  async function loadAllExams() {
    setFormExamOptions([]);
    setFormExamLoading(true);
    const res = await fetch("/api/admin/exams");
    if (res.ok) {
      const data = await res.json() as { id: string; title: string; kind?: string }[];
      // graded exams keep their own (open/code) questions, bank questions are not used there
      setFormExamOptions(data.filter((e) => e.kind !== "graded").map((e) => ({ id: e.id, name: e.title, assigned: false })));
    }
    setFormExamLoading(false);
  }

  async function loadBulkExams() {
    setBulkExamLoading(true);
    const res = await fetch("/api/admin/exams");
    if (res.ok) {
      const data = await res.json() as { id: string; title: string; kind?: string }[];
      setBulkExamOptions(data.filter((e) => e.kind !== "graded").map((e) => ({ id: e.id, name: e.title, assigned: false })));
    }
    setBulkExamLoading(false);
  }

  function openEdit(q: Question) {
    setEditQ(q);
    setShowAdd(false);
    setForm({
      text: q.text,
      type: q.type as "single" | "multiple",
      points: q.points,
      options: [...q.options, "", "", "", ""].slice(0, Math.max(4, q.options.length)),
      correctAnswers: [...q.correctAnswers],
      imageUrl: q.imageUrl ?? "",
      explanation: q.explanation ?? "",
      category: categoryOf(q),
      similarGroup: q.similarGroup ?? "",
    });
    setFormTeacherId(q.teacherId ?? "");
    setError("");
    loadExamsForQuestion(q.id);
  }

  function openAdd() {
    setEditQ(null);
    setShowAdd(true);
    setForm({ ...EMPTY_FORM, category: categoryFilter || EMPTY_FORM.category });
    setFormTeacherId("");
    setError("");
    loadAllExams();
  }

  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allPageSelected) {
      setSelectedIds((prev) => { const next = new Set(prev); paginated.forEach((q) => next.delete(q.id)); return next; });
    } else {
      setSelectedIds((prev) => { const next = new Set(prev); paginated.forEach((q) => next.add(q.id)); return next; });
    }
  }

  function toggleCorrect(idx: number) {
    setForm((prev) => {
      const has = prev.correctAnswers.includes(idx);
      if (prev.type === "single") return { ...prev, correctAnswers: has ? [] : [idx] };
      return { ...prev, correctAnswers: has ? prev.correctAnswers.filter((i) => i !== idx) : [...prev.correctAnswers, idx] };
    });
  }

  async function handleSave() {
    const opts = form.options.filter((o) => o.trim());
    if (opts.length < 2) { setError("Ən az 2 variant daxil edin"); return; }
    if (form.correctAnswers.length === 0) { setError("Ən az 1 düzgün cavab seçin"); return; }
    if (!form.text.trim()) { setError("Sual mətni daxil edin"); return; }

    setSaving(true);
    setError("");
    const payload = {
      ...form,
      options: opts,
      imageUrl: form.imageUrl || null,
      explanation: form.explanation || null,
      category: form.category.trim() || "ISTQB",
      similarGroup: form.similarGroup.trim() || null,
      lectureId: editQ ? (initialQuestions.find((q) => q.id === editQ.id) as unknown as { lectureId?: number })?.lectureId ?? 1 : 1,
      difficulty: "medium" as const,
      ...(isAdmin ? { teacherId: formTeacherId || null } : {}),
    };

    const url = editQ ? `/api/admin/questions/${editQ.id}` : "/api/admin/questions";
    const method = editQ ? "PUT" : "POST";
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });

    if (res.ok) {
      const updated = await res.json();
      const examIds = formExamOptions.filter((e) => e.assigned).map((e) => e.id);
      await fetch(`/api/admin/questions/${updated.id}/exams`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examIds }),
      });
      if (editQ) {
        setQuestions((prev) => prev.map((q) => q.id === updated.id ? updated : q));
      } else {
        setQuestions((prev) => [...prev, updated]);
      }
      setEditQ(null);
      setShowAdd(false);
    } else {
      const d = await res.json();
      setError(d.error ?? "Xəta baş verdi");
    }
    setSaving(false);
  }

  async function handleDelete(id: number) {
    if (!confirm("Bu sualı silmək istədiyinizə əminsiniz?")) return;
    await fetch(`/api/admin/questions/${id}`, { method: "DELETE" });
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    setSelectedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/admin/questions/import", { method: "POST", body: fd });
    const data = await res.json();
    setImporting(false);
    if (res.ok) {
      const msgs = [`${data.imported ?? 0} yeni sual əlavə edildi`, data.updated ? `${data.updated} sual yeniləndi` : ""].filter(Boolean);
      const errMsg = data.errors?.length ? `\n\nXətalar (${data.errors.length}):\n${data.errors.slice(0, 5).join("\n")}${data.errors.length > 5 ? `\n...+${data.errors.length - 5} daha` : ""}` : "";
      alert(msgs.join(", ") + errMsg);
      router.refresh();
    } else {
      alert("İdxal xətası");
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function saveBulkExam() {
    const examIds = bulkExamOptions.filter((e) => e.assigned).map((e) => e.id);
    if (!examIds.length) return;
    setBulkSaving(true);
    await fetch("/api/admin/questions/bulk-exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionIds: Array.from(selectedIds), examIds }),
    });
    setBulkSaving(false);
    setBulkExamOpen(false);
    setBulkExamOptions([]);
    setSelectedIds(new Set());
  }

  async function saveBulkTeacher() {
    setBulkTeacherSaving(true);
    await fetch("/api/admin/questions/bulk-teacher", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionIds: Array.from(selectedIds), teacherId: bulkTeacherId || null }),
    });
    setBulkTeacherSaving(false);
    setBulkTeacherOpen(false);
    setBulkTeacherId("");
    setSelectedIds(new Set());
    router.refresh();
  }

  async function saveBulkCategory() {
    const cat = bulkCategory.trim();
    if (!cat) return;
    setBulkCategorySaving(true);
    const res = await fetch("/api/admin/questions/bulk-category", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionIds: Array.from(selectedIds), category: cat }),
    });
    if (res.ok) {
      setQuestions((prev) => prev.map((q) => selectedIds.has(q.id) ? { ...q, category: cat } : q));
      setSelectedIds(new Set());
    }
    setBulkCategorySaving(false);
    setBulkCategoryOpen(false);
    setBulkCategory("");
  }

  const showForm = showAdd || editQ !== null;

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sual Bazası</h1>
          <p className="text-sm text-gray-500 mt-1">{questions.length} sual</p>
        </div>
        <div className="flex gap-2">
          <a href="/api/admin/questions/template" download className="btn-secondary text-sm">CSV Şablon</a>
          <label className="btn-secondary text-sm cursor-pointer">
            {importing ? "İdxal olunur..." : "CSV İdxal"}
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleImport} disabled={importing} />
          </label>
          <button onClick={openAdd} className="btn-primary text-sm">+ Sual Əlavə Et</button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[{ key: "", label: "Hamısı", n: questions.length }, ...categories.map((c) => ({ key: c, label: c, n: countByCategory(c) }))].map((t) => (
          <button key={t.key || "all"} type="button"
            onClick={() => { setCategoryFilter(t.key); setCurrentPage(1); setSelectedIds(new Set()); }}
            className={`px-3 py-1.5 rounded-full text-sm border ${categoryFilter === t.key ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-200 hover:border-blue-400"}`}>
            {t.label} <span className={categoryFilter === t.key ? "text-blue-100" : "text-gray-400"}>({t.n})</span>
          </button>
        ))}
      </div>

      {/* Search + per-page */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input type="text" placeholder="Sual axtar..." value={search}
          onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); setSelectedIds(new Set()); }}
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 flex-1 max-w-sm" />
        <span className="text-sm text-gray-500">{filtered.length} nəticə</span>
        <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
          className="border border-gray-300 rounded-lg px-2 py-2 text-sm focus:outline-none">
          {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} / səhifə</option>)}
        </select>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 mb-3 px-4 py-3 bg-blue-50 border border-blue-200 rounded-xl">
          <span className="text-sm font-semibold text-blue-800">{selectedIds.size} sual seçildi</span>
          <div className="relative">
            {bulkExamOpen && (
              <div className="fixed inset-0 z-10" onClick={() => setBulkExamOpen(false)} />
            )}
            <button
              onClick={() => {
                const opening = !bulkExamOpen;
                setBulkExamOpen(opening);
                if (opening) loadBulkExams();
              }}
              className="btn-primary text-sm py-1.5 px-3 flex items-center gap-1.5 relative z-20"
            >
              İmtahana Əlavə Et
              <svg className={`w-3.5 h-3.5 transition-transform ${bulkExamOpen ? "rotate-180" : ""}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {bulkExamOpen && (
              <div className="absolute left-0 top-full mt-1 z-20 w-72 bg-white border border-gray-200 rounded-xl shadow-xl p-3">
                <p className="text-xs font-semibold text-gray-600 mb-2">İmtahan(lar) seçin:</p>
                {bulkExamLoading ? (
                  <p className="text-sm text-gray-400 py-3 text-center">Yüklənir...</p>
                ) : bulkExamOptions.length === 0 ? (
                  <p className="text-sm text-gray-400 py-3 text-center">İmtahan tapılmadı</p>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-gray-50">
                    {bulkExamOptions.map((e) => (
                      <label key={e.id} className="flex items-center gap-2.5 px-2 py-2 hover:bg-blue-50 cursor-pointer rounded-lg">
                        <input type="checkbox" checked={e.assigned}
                          onChange={(ev) => setBulkExamOptions((prev) =>
                            prev.map((x) => x.id === e.id ? { ...x, assigned: ev.target.checked } : x)
                          )}
                          className="w-4 h-4 accent-blue-600" />
                        <span className="text-sm text-gray-800">{e.name}</span>
                      </label>
                    ))}
                  </div>
                )}
                {bulkExamOptions.some((e) => e.assigned) && (
                  <div className="flex flex-wrap gap-1 mt-2 pt-2 border-t border-gray-100">
                    {bulkExamOptions.filter((e) => e.assigned).map((e) => (
                      <span key={e.id} className="inline-flex items-center px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                        {e.name}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-2 mt-3 pt-2 border-t border-gray-100">
                  <button onClick={saveBulkExam}
                    disabled={bulkSaving || !bulkExamOptions.some((e) => e.assigned)}
                    className="btn-primary text-xs flex-1 py-1.5 disabled:opacity-50">
                    {bulkSaving ? "Saxlanılır..." : "Saxla"}
                  </button>
                  <button onClick={() => { setBulkExamOpen(false); setBulkExamOptions([]); }}
                    className="btn-secondary text-xs flex-1 py-1.5">Ləğv et</button>
                </div>
              </div>
            )}
          </div>
          {isAdmin && (
            <div className="relative">
              {bulkTeacherOpen && (
                <div className="fixed inset-0 z-10" onClick={() => setBulkTeacherOpen(false)} />
              )}
              <button
                onClick={() => setBulkTeacherOpen((o) => !o)}
                className="btn-secondary text-sm py-1.5 px-3 flex items-center gap-1.5 relative z-20"
              >
                Müəllimə Təhkim Et
                <svg className={`w-3.5 h-3.5 transition-transform ${bulkTeacherOpen ? "rotate-180" : ""}`}
                  fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {bulkTeacherOpen && (
                <div className="absolute left-0 top-full mt-1 z-20 w-64 bg-white border border-gray-200 rounded-xl shadow-xl p-3">
                  <p className="text-xs font-semibold text-gray-600 mb-2">Müəllim seçin:</p>
                  <select
                    value={bulkTeacherId}
                    onChange={(e) => setBulkTeacherId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-2 py-2 text-sm mb-3"
                  >
                    <option value="">— Müəllimsiz (admin) —</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <button onClick={saveBulkTeacher} disabled={bulkTeacherSaving}
                      className="btn-primary text-xs flex-1 py-1.5 disabled:opacity-50">
                      {bulkTeacherSaving ? "Saxlanılır..." : "Saxla"}
                    </button>
                    <button onClick={() => { setBulkTeacherOpen(false); setBulkTeacherId(""); }}
                      className="btn-secondary text-xs flex-1 py-1.5">Ləğv et</button>
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="relative">
            {bulkCategoryOpen && (
              <div className="fixed inset-0 z-10" onClick={() => setBulkCategoryOpen(false)} />
            )}
            <button onClick={() => setBulkCategoryOpen((o) => !o)}
              className="btn-secondary text-sm py-1.5 px-3 relative z-20">
              Kateqoriya Dəyiş
            </button>
            {bulkCategoryOpen && (
              <div className="absolute left-0 top-full mt-1 z-20 w-64 bg-white border border-gray-200 rounded-xl shadow-xl p-3">
                <p className="text-xs font-semibold text-gray-600 mb-2">Kateqoriya seçin və ya yazın:</p>
                <input list="question-categories" value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)}
                  placeholder="məs. Automation" maxLength={60}
                  className="w-full border border-gray-300 rounded-lg px-2 py-2 text-sm mb-3" />
                <div className="flex gap-2">
                  <button onClick={saveBulkCategory} disabled={bulkCategorySaving || !bulkCategory.trim()}
                    className="btn-primary text-xs flex-1 py-1.5 disabled:opacity-50">
                    {bulkCategorySaving ? "Saxlanılır..." : "Saxla"}
                  </button>
                  <button onClick={() => { setBulkCategoryOpen(false); setBulkCategory(""); }}
                    className="btn-secondary text-xs flex-1 py-1.5">Ləğv et</button>
                </div>
              </div>
            )}
          </div>
          <button onClick={() => setSelectedIds(new Set())}
            className="ml-auto text-sm text-blue-600 hover:text-blue-800 font-medium">
            Seçimi sıfırla
          </button>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="px-3 py-3 w-10">
                  <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAll}
                    className="w-4 h-4 accent-blue-600" />
                </th>
                <th className="text-left px-3 py-3 text-gray-500 font-medium w-12">#</th>
                <th className="text-left px-3 py-3 text-gray-500 font-medium">Sual</th>
                <th className="text-left px-3 py-3 text-gray-500 font-medium">Kateqoriya</th>
                <th className="text-left px-3 py-3 text-gray-500 font-medium">Tip</th>
                <th className="text-left px-3 py-3 text-gray-500 font-medium">Bal</th>
                <th className="text-right px-3 py-3 text-gray-500 font-medium">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((q) => (
                <tr key={q.id}
                  className={`border-b border-gray-50 hover:bg-gray-50 ${selectedIds.has(q.id) ? "bg-blue-50" : ""}`}>
                  <td className="px-3 py-3">
                    <input type="checkbox" checked={selectedIds.has(q.id)} onChange={() => toggleSelect(q.id)}
                      className="w-4 h-4 accent-blue-600" />
                  </td>
                  <td className="px-3 py-3 text-gray-400">{q.id}</td>
                  <td className="px-3 py-3 text-gray-900 max-w-xs truncate">{q.text}</td>
                  <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">
                    {categoryOf(q)}
                    {q.similarGroup && <div className="text-[11px] text-gray-400" title="Oxşar qrup">≈ {q.similarGroup}</div>}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${q.type === "single" ? "bg-blue-50 text-blue-700" : "bg-purple-50 text-purple-700"}`}>
                      {q.type === "single" ? "Tək" : "Çoxlu"}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-gray-600">{q.points}</td>
                  <td className="px-3 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => openEdit(q)}
                        className="text-xs text-blue-600 hover:text-blue-800 font-medium px-2 py-1 rounded hover:bg-blue-50">Redaktə</button>
                      <button onClick={() => handleDelete(q.id)}
                        className="text-xs text-red-600 hover:text-red-800 font-medium px-2 py-1 rounded hover:bg-red-50">Sil</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <p className="text-center text-gray-400 text-sm py-8">Nəticə tapılmadı</p>
          )}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-3 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} / {filtered.length}
              </span>
              <div className="flex gap-1">
                <button onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1}
                  className="px-2 py-1 text-xs rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50">← Əvvəl</button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
                  const p = start + i;
                  return p <= totalPages ? (
                    <button key={p} onClick={() => setCurrentPage(p)}
                      className={`px-2.5 py-1 text-xs rounded border ${p === currentPage ? "bg-blue-600 text-white border-blue-600" : "border-gray-200 hover:bg-gray-50"}`}>
                      {p}
                    </button>
                  ) : null;
                })}
                <button onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                  className="px-2 py-1 text-xs rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50">Sonra →</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-6 my-8">
            <h2 className="text-lg font-semibold text-gray-900 mb-5">
              {editQ ? `Sual #${editQ.id} redaktə et` : "Yeni sual əlavə et"}
            </h2>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tip</label>
                  <select value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as "single" | "multiple", correctAnswers: [] })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
                    <option value="single">Tək cavab</option>
                    <option value="multiple">Çoxlu cavab</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Bal</label>
                  <input type="number" min={1} value={form.points}
                    onChange={(e) => setForm({ ...form, points: parseInt(e.target.value) || 1 })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Kateqoriya <span className="text-gray-400 font-normal">(siyahıdan seçin və ya yenisini yazın)</span>
                </label>
                <input list="question-categories" value={form.category} maxLength={60}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Oxşar qrup <span className="text-gray-400 font-normal">(eyni qrupdakı suallardan tələbəyə yalnız biri düşür — istəyə görə)</span>
                </label>
                <input value={form.similarGroup} maxLength={80} placeholder="məs. L2 · String müqayisəsi"
                  onChange={(e) => setForm({ ...form, similarGroup: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Sual mətni</label>
                <textarea value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} rows={3}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  İzahat <span className="text-gray-400 font-normal">(imtahan bitdikdən sonra tələbəyə göstərilir — istəyə görə)</span>
                </label>
                <textarea value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} rows={2}
                  placeholder="Qısa izah: niyə bu cavab düzgündür? (Mühazirə N)"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Cavab variantları <span className="text-gray-400 font-normal">(düzgün cavab(lar)ı işarələyin)</span>
                </label>
                <div className="space-y-2">
                  {form.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <button type="button" onClick={() => toggleCorrect(idx)}
                        className={`flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                          form.correctAnswers.includes(idx) ? "border-green-500 bg-green-500" : "border-gray-300 bg-white"
                        }`}>
                        {form.correctAnswers.includes(idx) && (
                          <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 12 12">
                            <path d="M3.707 5.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4a1 1 0 00-1.414-1.414L5 6.586 3.707 5.293z" />
                          </svg>
                        )}
                      </button>
                      <input type="text" value={opt} onChange={(e) => {
                        const newOpts = [...form.options];
                        newOpts[idx] = e.target.value;
                        setForm({ ...form, options: newOpts });
                      }} placeholder={`Variant ${idx + 1}`}
                        className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                    </div>
                  ))}
                </div>
                {form.options.length < 8 && (
                  <button type="button" onClick={() => setForm({ ...form, options: [...form.options, ""] })}
                    className="text-xs text-blue-600 hover:underline mt-2">+ Variant əlavə et</button>
                )}
              </div>

              {/* Teacher selector (admin only) */}
              {isAdmin && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Müəllim</label>
                  <select
                    value={formTeacherId}
                    onChange={(e) => setFormTeacherId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="">— Müəllimsiz (admin) —</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Exam multi-select */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  İmtahanlar <span className="text-gray-400 font-normal">(bu sualın daxil olacağı imtahanları seçin)</span>
                </label>
                <ExamMultiSelect
                  options={formExamOptions}
                  onChange={setFormExamOptions}
                  loading={formExamLoading}
                />
              </div>

              {error && <p className="text-red-600 text-sm">{error}</p>}
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={handleSave} disabled={saving} className="btn-primary flex-1">
                {saving ? "Saxlanılır..." : "Saxla"}
              </button>
              <button onClick={() => { setEditQ(null); setShowAdd(false); }} className="btn-secondary flex-1">Ləğv et</button>
            </div>
          </div>
        </div>
      )}
      <datalist id="question-categories">
        {categories.map((c) => <option key={c} value={c} />)}
      </datalist>
    </>
  );
}
