"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { GradedItem, Answers } from "@/lib/graded";

type Item = GradedItem & { html: string };
type Perm = "view" | "take" | null;
interface Student { id: string; name: string; email: string; groupName: string | null; permission: Perm; hasRun: boolean }
interface Run {
  id: string; userId: string; email: string; name: string; status: string;
  startedAt: string; submittedAt: string | null; deadlineAt: string;
  answers: Answers; manual: Record<string, number>;
  perItem: Record<string, { auto: number; manual: number | null; final: number; max: number }>;
  bySection: Record<string, { score: number; max: number }>;
  total: number; max: number; pct: number; level: { label: string; tone: string }; needsReview: number;
  criteria: Record<string, { label: string; weight: number; matched: boolean }[]>;
  stuffing?: Record<string, string>;
  events: { key: string; label: string; value: number }[];
  comment: string; publishedAt: string | null; emailedAt: string | null;
}
interface Props {
  examId: string; isActive: boolean; mailReady: boolean;
  sections: { id: string; title: string; hint: string }[];
  items: Item[]; students: Student[]; runs: Run[];
}

const TONE: Record<string, string> = { ok: "bg-green-100 text-green-700", info: "bg-blue-100 text-blue-700", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-700" };
// Fixed time zone + manual layout: identical on the server (UTC on Vercel) and in the browser, so no hydration mismatch.
const BAKU = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baku", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmt = (s: string | null) => {
  if (!s) return "—";
  const p = Object.fromEntries(BAKU.formatToParts(new Date(s)).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month} ${p.hour}:${p.minute}`;
};
const statusLabel = (s: string) => (s === "submitted" ? ["Təhvil verdi", "bg-green-100 text-green-700"] : s === "timeout" ? ["Vaxt bitdi", "bg-amber-100 text-amber-800"] : ["Davam edir", "bg-blue-100 text-blue-700"]);
const TYPE_LABEL: Record<string, string> = { single: "Tək seçim", multiple: "Çox seçim", text: "Açıq", code: "Kod" };

export default function GradedAdminClient(p: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"results" | "access" | "questions">(p.items.length ? "results" : "questions");
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const flash = (text: string, bad = false) => { setMsg({ text, bad }); setTimeout(() => setMsg(null), 6000); };

  return (
    <div>
      <div className="flex gap-2 mb-4" role="tablist">
        {([["results", `Nəticələr (${p.runs.length})`], ["access", `Giriş icazəsi (${p.students.filter((s) => s.permission).length})`], ["questions", `Suallar və cavablar (${p.items.length})`]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setOpenRun(null); }}
            className={`text-sm px-4 py-2 rounded-lg border ${tab === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"}`}>{label}</button>
        ))}
      </div>
      {msg && <div role="status" className={`mb-4 text-sm rounded-lg px-4 py-3 ${msg.bad ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"}`}>{msg.text}</div>}
      {tab === "results" && (openRun
        ? <RunDetail {...p} run={p.runs.find((r) => r.id === openRun)!} onBack={() => setOpenRun(null)} flash={flash} refresh={() => router.refresh()} />
        : <Results {...p} onOpen={setOpenRun} flash={flash} refresh={() => router.refresh()} />)}
      {tab === "access" && <Access {...p} flash={flash} refresh={() => router.refresh()} />}
      {tab === "questions" && <Questions {...p} flash={flash} refresh={() => router.refresh()} />}
    </div>
  );
}

type Ctl = { flash: (t: string, bad?: boolean) => void; refresh: () => void };

// ───────────────────────── Results ─────────────────────────
function Results(p: Props & Ctl & { onOpen: (id: string) => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const finished = p.runs.filter((r) => r.status !== "in_progress");
  const ready = finished.filter((r) => r.needsReview === 0);
  const avg = ready.length ? Math.round((ready.reduce((t, r) => t + r.pct, 0) / ready.length) * 10) / 10 : null;
  const sorted = [...p.runs].sort((a, b) => b.total - a.total);
  const pending = p.runs.reduce((t, r) => t + r.needsReview, 0);

  async function publish(email: boolean) {
    const ids = [...sel];
    if (!ids.length) return p.flash("Əvvəlcə tələbələri seçin", true);
    const word = email ? "email ilə göndərilsin" : "portalda göstərilsin";
    if (!confirm(`${ids.length} tələbənin nəticəsi ${word}?`)) return;
    setBusy(true);
    const res = await fetch(`/api/admin/gexam/${p.examId}/publish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runIds: ids, email }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return p.flash(d.error ?? "Xəta", true);
    const ok = d.results.filter((r: { ok: boolean }) => r.ok).length;
    const bad = d.results.filter((r: { ok: boolean }) => !r.ok);
    p.flash(`${ok} nəticə ${email ? "göndərildi" : "açıldı"}.` + (bad.length ? ` Alınmadı: ${bad.map((b: { email: string; error: string }) => `${b.email} (${b.error})`).join(", ")}` : ""), bad.length > 0);
    setSel(new Set());
    p.refresh();
  }

  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        <Stat v={p.students.filter((s) => s.permission === "take").length} l="Yazmağa icazəli" />
        <Stat v={p.runs.length} l="Başlayıb" />
        <Stat v={finished.length} l="Bitirib" />
        <Stat v={avg === null ? "—" : `${avg}%`} l="Orta nəticə (yoxlanmış)" />
        <Stat v={pending} l="Yoxlanmalı açıq cavab" warn={pending > 0} />
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button disabled={busy} onClick={() => publish(false)} className="btn-secondary text-sm py-1.5 px-3">Seçilənlərə nəticəni portalda göstər</button>
        <button disabled={busy || !p.mailReady} onClick={() => publish(true)} title={p.mailReady ? "" : "SMTP qurulmayıb (README)"} className="btn-primary text-sm py-1.5 px-3">Seçilənlərə email göndər</button>
        {!p.mailReady && <span className="text-xs text-amber-700">Email qurulmayıb: SMTP dəyişənləri lazımdır</span>}
        <div className="flex-1" />
        <a href={`/api/admin/gexam/${p.examId}/export`} className="btn-secondary text-sm py-1.5 px-3">CSV yüklə</a>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="p-2"><input type="checkbox" aria-label="Hamısını seç" checked={sel.size > 0 && sel.size === finished.length}
                onChange={(e) => setSel(e.target.checked ? new Set(finished.map((r) => r.id)) : new Set())} /></th>
              <th className="text-left p-2">Tələbə</th><th className="text-left p-2">Status</th>
              <th className="text-left p-2">Başladı</th><th className="text-left p-2">Bitirdi</th>
              {p.sections.map((s) => <th key={s.id} className="text-right p-2" title={s.title}>{s.id}</th>)}
              <th className="text-right p-2">Cəmi</th><th className="text-right p-2">%</th><th className="text-left p-2">Səviyyə</th>
              <th className="text-left p-2">Diqqət</th><th className="text-left p-2">Nəticə</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && <tr><td colSpan={12 + p.sections.length} className="text-center text-gray-400 py-8">Hələ heç kim başlamayıb</td></tr>}
            {sorted.map((r) => {
              const [st, stc] = statusLabel(r.status);
              const flags = r.events.filter((e) => e.value > 0 && e.key !== "codePasteChars");
              return (
                <tr key={r.id} className="border-t border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => p.onOpen(r.id)}>
                  <td className="p-2" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`${r.email} seç`} disabled={r.status === "in_progress"} checked={sel.has(r.id)}
                      onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(r.id); else n.delete(r.id); setSel(n); }} />
                  </td>
                  <td className="p-2"><div className="font-medium text-gray-900">{r.name}</div><div className="text-xs text-gray-500">{r.email}</div></td>
                  <td className="p-2"><span className={`text-xs px-2 py-0.5 rounded-full ${stc}`}>{st}</span></td>
                  <td className="p-2 text-gray-600 whitespace-nowrap">{fmt(r.startedAt)}</td>
                  <td className="p-2 text-gray-600 whitespace-nowrap">{fmt(r.submittedAt)}</td>
                  {p.sections.map((s) => <td key={s.id} className="p-2 text-right tabular-nums">{r.bySection[s.id]?.score ?? 0}</td>)}
                  <td className="p-2 text-right font-bold tabular-nums">{r.total}/{r.max}</td>
                  <td className="p-2 text-right tabular-nums">{r.pct}%</td>
                  <td className="p-2">{r.needsReview ? <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{r.needsReview} yoxlanmalı</span>
                    : <span className={`text-xs px-2 py-0.5 rounded-full ${TONE[r.level.tone]}`}>{r.level.label}</span>}</td>
                  <td className="p-2">{flags.length ? <span className="text-xs text-red-700" title={flags.map((f) => `${f.label}: ${f.value}`).join("\n")}>⚠ {flags.map((f) => f.value).reduce((a, b) => a + b, 0)}</span> : <span className="text-xs text-gray-400">—</span>}</td>
                  <td className="p-2 text-xs text-gray-500 whitespace-nowrap">{r.emailedAt ? "Email ✓" : r.publishedAt ? "Portalda" : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500 mt-3">Səviyyə: 85%+ Strong Junior · 70–84% Junior · 50–69% Intern · 50%-dən aşağı Hazır deyil. Səviyyə bütün açıq cavablar yoxlanandan sonra göstərilir. Sətrə basın: cavablar və qiymətləndirmə açılır.</p>
    </div>
  );
}

function Stat({ v, l, warn }: { v: string | number; l: string; warn?: boolean }) {
  return <div className={`card py-3 ${warn ? "border-amber-300" : ""}`}><div className="text-2xl font-bold text-gray-900">{v}</div><div className="text-xs text-gray-500">{l}</div></div>;
}

// ───────────────────────── One student's paper ─────────────────────────
function RunDetail(p: Props & Ctl & { run: Run; onBack: () => void }) {
  const r = p.run;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [comment, setComment] = useState(r.comment);
  const [busy, setBusy] = useState(false);
  if (!r) return null;

  async function put(body: object, ok: string) {
    setBusy(true);
    const res = await fetch(`/api/admin/gexam/${p.examId}/runs/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return p.flash(d.error ?? "Saxlanmadı", true), false;
    p.flash(ok); p.refresh(); return true;
  }
  async function saveScore(it: Item, value: number | null) {
    if (await put({ manual: { [it.id]: value } }, `${it.key} balı saxlanıldı`)) setDraft((d) => { const n = { ...d }; delete n[it.id]; return n; });
  }
  async function acceptAllAuto() {
    const manual: Record<string, number> = {};
    for (const it of p.items) if ((it.type === "text" || it.type === "code") && r.perItem[it.id]?.manual === null) manual[it.id] = r.perItem[it.id].auto;
    if (!Object.keys(manual).length) return p.flash("Qəbul ediləcək təklif yoxdur");
    if (!confirm(`${Object.keys(manual).length} açıq cavab üçün avtomatik təklif yekun bal kimi qəbul edilsin?`)) return;
    await put({ manual }, "Təkliflər qəbul edildi");
  }
  async function reset() {
    if (!confirm(`${r.email} üçün cəhd silinsin? Tələbə imtahanı sıfırdan yenidən başlaya biləcək. Cavablar və ballar geri qaytarılmır.`)) return;
    const res = await fetch(`/api/admin/gexam/${p.examId}/runs/${r.id}`, { method: "DELETE" });
    if (res.ok) { p.flash("Cəhd silindi"); p.onBack(); p.refresh(); } else p.flash("Silinmədi", true);
  }

  const [st, stc] = statusLabel(r.status);
  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <button onClick={p.onBack} className="btn-secondary text-sm py-1.5 px-3">← Siyahı</button>
        <div className="flex-1" />
        <button disabled={busy} onClick={acceptAllAuto} className="btn-secondary text-sm py-1.5 px-3">Yoxlanmamış təklifləri qəbul et</button>
        <button onClick={reset} className="text-sm py-1.5 px-3 rounded-lg border border-red-200 text-red-700 hover:bg-red-50">Cəhdi sil</button>
      </div>
      <div className="card mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div><div className="text-lg font-semibold">{r.name}</div><div className="text-sm text-gray-500">{r.email}</div></div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${stc}`}>{st}</span>
          <div className="flex-1" />
          <div className="text-right"><div className="text-2xl font-bold">{r.total} / {r.max}</div>
            <div className="text-sm">{r.pct}% · {r.needsReview ? <span className="text-amber-700">{r.needsReview} cavab yoxlanmalı</span> : <b>{r.level.label}</b>}</div></div>
        </div>
        <div className="text-xs text-gray-500 mt-2">Başladı {fmt(r.startedAt)} · Bitirdi {fmt(r.submittedAt)} · Son tarix {fmt(r.deadlineAt)}</div>
        <div className="flex flex-wrap gap-2 mt-3">
          {p.sections.map((s) => <span key={s.id} className="text-xs bg-gray-100 rounded px-2 py-1">{s.title}: <b>{r.bySection[s.id]?.score ?? 0}/{r.bySection[s.id]?.max ?? 0}</b></span>)}
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          {r.events.map((e) => <span key={e.key} className={`text-xs rounded px-2 py-1 ${e.value > 0 ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-400"}`}>{e.label}: {e.value}</span>)}
        </div>
      </div>

      {p.sections.map((s) => (
        <div key={s.id} className="card mb-4">
          <h2 className="font-semibold text-gray-900 mb-2">{s.title}</h2>
          {p.items.filter((i) => i.section === s.id).map((it) => {
            const a = r.answers[it.id];
            const sc = r.perItem[it.id];
            const open = it.type === "text" || it.type === "code";
            const pill = sc.final >= it.points ? "bg-green-100 text-green-700" : sc.final > 0 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700";
            return (
              <div key={it.id} className="border-t border-gray-100 py-4 first:border-0">
                <div className="flex items-start gap-2">
                  <b className="text-gray-500 w-10">{it.key}</b>
                  <div className="flex-1 text-sm text-gray-900 [&_ul]:list-disc [&_ul]:pl-5 [&_code]:bg-gray-100 [&_code]:px-1 [&_code]:rounded" dangerouslySetInnerHTML={{ __html: it.html }} />
                  <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${open && sc.manual === null && a ? "bg-amber-100 text-amber-800" : pill}`}>
                    {sc.final} / {it.points}{open && sc.manual === null && a ? " (təklif)" : ""}
                  </span>
                </div>
                {it.code && <pre className="mt-2 ml-12 bg-slate-900 text-slate-100 text-xs rounded-lg p-3 overflow-auto">{it.code}</pre>}
                {!open && (
                  <div className="ml-12 mt-2 space-y-1">
                    {it.options.map((o) => {
                      const picked = Array.isArray(a) ? a.includes(o.id) : a === o.id;
                      const right = it.correct.includes(o.id);
                      return <div key={o.id} className={`text-sm font-mono px-2 py-1 rounded ${right ? "bg-green-50 text-green-800 font-semibold" : picked ? "bg-red-50 text-red-700 line-through" : "text-gray-600"}`}>
                        {picked ? "● " : "○ "}{o.text}{right ? "  ✓ düzgün" : ""}{picked && !right ? "  ✗ seçib" : ""}</div>;
                    })}
                    {!a && <p className="text-xs text-gray-400">Cavab verməyib</p>}
                  </div>
                )}
                {open && (
                  <div className="ml-12 mt-2 space-y-2">
                    {a ? <pre className="text-sm bg-gray-50 border border-gray-200 rounded-lg p-3 whitespace-pre-wrap break-words font-mono">{String(a)}</pre> : <p className="text-sm text-gray-400">Cavab yazmayıb (0 bal)</p>}
                    {a && (r.criteria[it.id]?.length ?? 0) > 0 && (
                      <div className="text-xs">
                        <div className="text-gray-500 mb-1">Meyarlara uyğunluq → avtomatik təklif: <b>{sc.auto} / {it.points}</b></div>
                        {r.stuffing?.[it.id] && <div className="mb-1 px-2 py-1 rounded bg-red-50 border border-red-200 text-red-700">⚠ Açar söz doldurma şübhəsi: {r.stuffing[it.id]}. Avtomatik balı əl ilə yoxlayın.</div>}
                        <ul className="space-y-0.5">{r.criteria[it.id].map((c, i) => <li key={i} className={c.matched ? "text-green-700" : "text-gray-400"}>{c.matched ? "✓" : "✗"} {c.label} <span className="text-gray-400">({c.weight})</span></li>)}</ul>
                      </div>
                    )}
                    {(it.rubric?.guide || it.modelAnswer) && (
                      <details className="text-xs"><summary className="cursor-pointer text-blue-600">Meyar və model cavab</summary>
                        {it.rubric?.guide && <p className="mt-1 text-gray-700">{it.rubric.guide}</p>}
                        {it.modelAnswer && <pre className="mt-1 bg-slate-900 text-slate-100 rounded p-2 overflow-auto">{it.modelAnswer}</pre>}
                      </details>
                    )}
                    {a && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="text-xs text-gray-600" htmlFor={`g-${it.id}`}>Yekun bal (0–{it.points}):</label>
                        <input id={`g-${it.id}`} type="number" min={0} max={it.points} step={0.5}
                          value={draft[it.id] ?? (sc.manual !== null ? String(sc.manual) : "")}
                          placeholder={String(sc.auto)}
                          onChange={(e) => setDraft((d) => ({ ...d, [it.id]: e.target.value }))}
                          className="w-24 border border-gray-300 rounded px-2 py-1 text-sm" />
                        <button disabled={busy} className="btn-primary text-xs py-1 px-3" onClick={() => {
                          const raw = draft[it.id] ?? (sc.manual !== null ? String(sc.manual) : String(sc.auto));
                          const v = Number(raw);
                          if (raw.trim() === "" || isNaN(v) || v < 0 || v > it.points) return p.flash(`Bal 0 ilə ${it.points} arasında olmalıdır`, true);
                          saveScore(it, v);
                        }}>{sc.manual === null && draft[it.id] === undefined ? "Təklifi təsdiqlə" : "Saxla"}</button>
                        {sc.manual !== null && <button disabled={busy} className="text-xs text-gray-500 underline" onClick={() => saveScore(it, null)}>Avtomatik təklifə qaytar</button>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
      <div className="card">
        <h2 className="font-semibold mb-2">Müəllim qeydi <span className="text-xs text-gray-400 font-normal">(nəticə göndəriləndə tələbə görür)</span></h2>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2 text-sm min-h-[90px]" aria-label="Müəllim qeydi" />
        <button disabled={busy} onClick={() => put({ comment }, "Qeyd saxlanıldı")} className="btn-primary text-sm mt-2">Qeydi saxla</button>
      </div>
    </div>
  );
}

// ───────────────────────── Access ─────────────────────────
function Access(p: Props & Ctl) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => p.students.filter((s) => !q || `${s.name} ${s.email} ${s.groupName ?? ""}`.toLowerCase().includes(q.toLowerCase())), [p.students, q]);

  async function setPerm(userIds: string[], permission: "view" | "take" | "none") {
    if (!userIds.length) return p.flash("Əvvəlcə tələbələri seçin", true);
    setBusy(true);
    const res = await fetch(`/api/admin/gexam/${p.examId}/access`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userIds, permission }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return p.flash(d.error ?? "Xəta", true);
    p.flash(`${d.updated} tələbə yeniləndi`);
    setSel(new Set());
    p.refresh();
  }

  return (
    <div>
      <div className="card mb-4 text-sm text-gray-700">
        <b>Necə işləyir:</b> İcazə verilməyən tələbə bu imtahanı heç görmür, nə adını, nə suallarını.
        <b> Yazma</b> icazəsi olan tələbə imtahan aktiv olanda başlaya bilir. <b>Baxış</b> icazəsi olan tələbə sualları yalnız oxuya bilir, cavab yaza bilmir.
        {!p.isActive && <span className="block mt-1 text-amber-700">İmtahan hazırda deaktivdir: «İmtahanlar» səhifəsində «Aktiv» edəndə icazəlilər başlaya biləcək.</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, email və ya qrup üzrə axtar" className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-64" aria-label="Axtar" />
        <div className="flex-1" />
        <span className="text-xs text-gray-500">{sel.size} seçilib</span>
        <button disabled={busy} onClick={() => setPerm([...sel], "take")} className="btn-primary text-sm py-1.5 px-3">Yazmağa icazə ver</button>
        <button disabled={busy} onClick={() => setPerm([...sel], "view")} className="btn-secondary text-sm py-1.5 px-3">Yalnız baxış</button>
        <button disabled={busy} onClick={() => setPerm([...sel], "none")} className="text-sm py-1.5 px-3 rounded-lg border border-red-200 text-red-700 hover:bg-red-50">İcazəni götür</button>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500"><tr>
            <th className="p-2"><input type="checkbox" aria-label="Hamısını seç" checked={list.length > 0 && list.every((s) => sel.has(s.id))}
              onChange={(e) => setSel(e.target.checked ? new Set(list.map((s) => s.id)) : new Set())} /></th>
            <th className="text-left p-2">Tələbə</th><th className="text-left p-2">Qrup</th><th className="text-left p-2">İcazə</th><th className="text-left p-2">Cəhd</th>
          </tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} className="text-center text-gray-400 py-8">Tələbə tapılmadı. Tələbələr əvvəlcə portalda qeydiyyatdan keçməli və ya «İstifadəçilər» bölməsindən əlavə edilməlidir.</td></tr>}
            {list.map((s) => (
              <tr key={s.id} className="border-t border-gray-100">
                <td className="p-2"><input type="checkbox" aria-label={`${s.email} seç`} checked={sel.has(s.id)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(s.id); else n.delete(s.id); setSel(n); }} /></td>
                <td className="p-2"><div className="font-medium">{s.name}</div><div className="text-xs text-gray-500">{s.email}</div></td>
                <td className="p-2 text-gray-600">{s.groupName ?? "—"}</td>
                <td className="p-2">
                  <select value={s.permission ?? "none"} disabled={busy} aria-label={`${s.email} icazəsi`}
                    onChange={(e) => setPerm([s.id], e.target.value as "view" | "take" | "none")}
                    className={`border rounded px-2 py-1 text-sm ${s.permission === "take" ? "border-green-300 bg-green-50" : s.permission === "view" ? "border-indigo-300 bg-indigo-50" : "border-gray-300"}`}>
                    <option value="none">İcazə yoxdur</option>
                    <option value="view">Yalnız baxış</option>
                    <option value="take">Yaza bilər</option>
                  </select>
                </td>
                <td className="p-2 text-xs text-gray-500">{s.hasRun ? "Başlayıb" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ───────────────────────── Questions + key ─────────────────────────
function Questions(p: Props & Ctl) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ errors?: string[]; warnings?: string[] } | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    let json: unknown;
    try { json = JSON.parse(await file.text()); } catch { return p.flash("JSON oxunmadı", true); }
    if (p.items.length && !confirm("Mövcud suallar faylla əvəz olunsun?")) return;
    setBusy(true);
    const res = await fetch(`/api/admin/gexam/${p.examId}/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    setReport({ errors: d.errors, warnings: d.warnings });
    if (!res.ok) return p.flash(d.error ?? "Yüklənmədi", true);
    p.flash(`${d.items} sual yükləndi (${d.points} bal)`);
    p.refresh();
  }

  return (
    <div>
      <div className="card mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px]">
            <div className="font-semibold">Sualları fayldan yüklə</div>
            <div className="text-xs text-gray-500">JSON faylı: suallar, cavab açarı, açıq suallar üçün meyarlar və model cavablar. Cavab açarı yalnız bu səhifədə görünür, tələbəyə heç vaxt göndərilmir.</div>
          </div>
          <label className={`btn-primary text-sm cursor-pointer ${busy ? "opacity-50" : ""}`}>
            {busy ? "Yüklənir…" : "JSON seç və yüklə"}
            <input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        {report?.errors?.length ? <ul className="mt-3 text-xs text-red-700 list-disc pl-5">{report.errors.map((e, i) => <li key={i}>{e}</li>)}</ul> : null}
        {report?.warnings?.length ? <ul className="mt-3 text-xs text-amber-700 list-disc pl-5">{report.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul> : null}
      </div>
      {p.sections.map((s) => (
        <div key={s.id} className="card mb-4">
          <h2 className="font-semibold">{s.title}</h2>
          {s.hint && <p className="text-xs text-gray-500 mb-2">{s.hint}</p>}
          {p.items.filter((i) => i.section === s.id).map((it) => (
            <div key={it.id} className="border-t border-gray-100 py-3 first:border-0">
              <div className="flex items-start gap-2">
                <b className="text-gray-500 w-10">{it.key}</b>
                <div className="flex-1 text-sm [&_ul]:list-disc [&_ul]:pl-5 [&_code]:bg-gray-100 [&_code]:px-1 [&_code]:rounded" dangerouslySetInnerHTML={{ __html: it.html }} />
                <span className="text-xs text-gray-500 whitespace-nowrap">{TYPE_LABEL[it.type]} · {it.points} bal</span>
              </div>
              {it.code && <pre className="mt-2 ml-12 bg-slate-900 text-slate-100 text-xs rounded-lg p-3 overflow-auto">{it.code}</pre>}
              {it.options.length > 0 && (
                <div className="ml-12 mt-2 space-y-0.5">
                  {it.options.map((o) => <div key={o.id} className={`text-sm font-mono ${it.correct.includes(o.id) ? "text-green-700 font-semibold" : "text-gray-600"}`}>{it.correct.includes(o.id) ? "✓ " : "· "}{o.text}</div>)}
                </div>
              )}
              {(it.type === "text" || it.type === "code") && (
                <div className="ml-12 mt-2 text-xs space-y-1">
                  {it.rubric?.criteria?.length ? <ul className="text-gray-700">{it.rubric.criteria.map((c, i) => <li key={i}>• {c.label} <span className="text-gray-400">(çəki {c.weight})</span></li>)}</ul> : <p className="text-amber-700">Meyar yoxdur: bu sual yalnız əl ilə qiymətləndiriləcək</p>}
                  {it.modelAnswer && <details><summary className="cursor-pointer text-blue-600">Model cavab</summary><pre className="mt-1 bg-slate-900 text-slate-100 rounded p-2 overflow-auto">{it.modelAnswer}</pre></details>}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
