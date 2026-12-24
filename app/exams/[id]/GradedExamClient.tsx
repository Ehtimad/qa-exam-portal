"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Answer, Answers } from "@/lib/graded";

interface PaperItem {
  id: string; section: string; type: "single" | "multiple" | "text" | "code";
  html: string; code: string | null; points: number; options: { id: string; text: string }[];
}
interface Props {
  mode: "take" | "view";
  examId: string; title: string;
  sections: { id: string; title: string; hint: string }[];
  items: PaperItem[];
  answers: Answers;
  deadline: number; serverNow: number;
  watermark: string;
}

type Counters = { focusLost: number; copyBlocked: number; pasteBlocked: number; printScreen: number; shortcutBlocked: number; codePastes: number; codePasteChars: number; largeInserts: number };
const ZERO: Counters = { focusLost: 0, copyBlocked: 0, pasteBlocked: 0, printScreen: 0, shortcutBlocked: 0, codePastes: 0, codePasteChars: 0, largeInserts: 0 };

const answered = (a: Answer | undefined) => a !== undefined && (Array.isArray(a) ? a.length > 0 : a.trim().length > 0);

function watermarkUrl(text: string, at: number) {
  const safe = text.replace(/[<>&"']/g, "");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='360' height='200'><text x='10' y='110' transform='rotate(-24 180 100)' font-family='Arial' font-size='15' fill='rgba(20,40,80,0.09)'>${safe} · ${new Date(at).toISOString().slice(0, 10)}</text></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export default function GradedExamClient(p: Props) {
  const router = useRouter();
  const take = p.mode === "take";
  const [answers, setAnswers] = useState<Answers>(p.answers);
  const [hidden, setHidden] = useState(false);
  const [toast, setToast] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(p.serverNow - Date.now());
  const counters = useRef<Counters>({ ...ZERO });
  const answersRef = useRef(answers);
  const dirty = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finished = useRef(false);
  const warned = useRef<Set<number>>(new Set());

  answersRef.current = answers;

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? "" : t)), 3500);
  }, []);

  // ── Save ──
  const save = useCallback(async () => {
    if (!take || finished.current) return;
    setSaveState("saving");
    try {
      const res = await fetch(`/api/gexam/${p.examId}/save`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answersRef.current, events: counters.current }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 409 && d.closed) { finished.current = true; router.refresh(); return; }
      if (!res.ok) throw new Error(d.error);
      if (typeof d.serverNow === "number") offset.current = d.serverNow - Date.now();
      dirty.current = false;
      setSaveState("saved");
      setSavedAt(new Date().toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    } catch {
      setSaveState("error");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(save, 4000);
    }
  }, [p.examId, router, take]);

  const queueSave = useCallback((ms: number) => {
    dirty.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(save, ms);
  }, [save]);

  const submit = useCallback(async (auto: boolean) => {
    if (!take || finished.current) return;
    finished.current = true;
    setSubmitting(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    for (let i = 0; i < 4; i++) {
      try {
        const res = await fetch(`/api/gexam/${p.examId}/submit`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: answersRef.current, events: counters.current, auto }),
        });
        if (res.ok || res.status === 404) break;
      } catch { /* retry */ }
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    router.refresh();
  }, [p.examId, router, take]);

  // ── Timer (server time) ──
  useEffect(() => {
    if (!take) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    const s = setInterval(() => { save(); }, 20_000);
    return () => { clearInterval(t); clearInterval(s); };
  }, [save, take]);

  const remaining = take ? Math.max(0, p.deadline - (now + offset.current)) : 0;
  useEffect(() => {
    if (!take) return;
    const mins = Math.ceil(remaining / 60_000);
    for (const w of [10, 5, 1]) {
      if (mins <= w && remaining > 0 && !warned.current.has(w)) { warned.current.add(w); flash(`Diqqət: ${w} dəqiqədən az vaxt qalıb`); }
    }
    if (remaining <= 0 && !finished.current) submit(true);
  }, [remaining, take, flash, submit]);

  // ── Protection: copy / paste / screenshot / leaving the page ──
  useEffect(() => {
    const isAnswerField = (el: EventTarget | null) => el instanceof HTMLTextAreaElement && !!el.dataset.kind;
    const kindOf = (el: EventTarget | null) => (el instanceof HTMLTextAreaElement ? el.dataset.kind : undefined);

    const onCopy = (e: ClipboardEvent) => {
      if (isAnswerField(e.target)) return; // own answer text may be copied inside the field
      e.preventDefault();
      counters.current.copyBlocked++;
      flash("Sualları kopyalamaq olmaz");
    };
    const onPaste = (e: ClipboardEvent) => {
      const kind = kindOf(e.target);
      const len = e.clipboardData?.getData("text")?.length ?? 0;
      if (kind === "code") { counters.current.codePastes++; counters.current.codePasteChars += len; return; }
      e.preventDefault();
      counters.current.pasteBlocked++;
      flash(kind === "text" ? "Açıq suallarda paste qadağandır — cavabı özünüz yazın" : "Paste qadağandır");
    };
    const onBeforeInput = (e: InputEvent) => {
      if (kindOf(e.target) === "text" && (e.inputType === "insertFromPaste" || e.inputType === "insertFromDrop" || e.inputType === "insertFromPasteAsQuotation")) {
        e.preventDefault(); counters.current.pasteBlocked++; flash("Açıq suallarda paste qadağandır — cavabı özünüz yazın");
      }
    };
    const onDrop = (e: DragEvent) => {
      if (kindOf(e.target) === "code") return;
      e.preventDefault(); counters.current.pasteBlocked++;
    };
    const onDragStart = (e: DragEvent) => { if (!isAnswerField(e.target)) e.preventDefault(); };
    const onContext = (e: MouseEvent) => { e.preventDefault(); };
    const shield = () => { setHidden(true); };
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const devtools = k === "f12" || (mod && e.shiftKey && ["i", "j", "c"].includes(k)) || (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k));
      const blocked = (mod && ["p", "s", "u"].includes(k)) || devtools;
      if (blocked) { e.preventDefault(); counters.current.shortcutBlocked++; flash("Bu qısayol imtahanda bloklanıb"); return; }
      // macOS screenshot (Cmd+Shift+3/4/5) and Windows snipping (Win+Shift+S): hide the paper at once
      if ((e.metaKey && e.shiftKey && ["3", "4", "5", "6"].includes(k)) || (e.shiftKey && e.metaKey && k === "s")) {
        counters.current.printScreen++; shield();
      }
      if (mod && ["c", "x"].includes(k) && !isAnswerField(e.target)) { e.preventDefault(); counters.current.copyBlocked++; }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        counters.current.printScreen++; shield();
        navigator.clipboard?.writeText("").catch(() => {});
        flash("Screenshot qadağandır — qeydə alındı");
      }
    };
    let away = false;
    const leave = () => { if (!away) { away = true; counters.current.focusLost++; queueSave(300); } shield(); };
    const back = () => { away = false; };
    const onVis = () => { if (document.hidden) leave(); };

    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCopy, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("beforeinput", onBeforeInput as EventListener, true);
    document.addEventListener("drop", onDrop, true);
    document.addEventListener("dragstart", onDragStart, true);
    document.addEventListener("contextmenu", onContext, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    const onBefore = (e: BeforeUnloadEvent) => { if (take && dirty.current && !finished.current) { save(); e.preventDefault(); } };
    window.addEventListener("beforeunload", onBefore);
    return () => {
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCopy, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("beforeinput", onBeforeInput as EventListener, true);
      document.removeEventListener("drop", onDrop, true);
      document.removeEventListener("dragstart", onDragStart, true);
      document.removeEventListener("contextmenu", onContext, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
      window.removeEventListener("beforeunload", onBefore);
    };
  }, [flash, queueSave, save, take]);

  // ── Answers ──
  function setAnswer(id: string, v: Answer | undefined, delay = 400) {
    setAnswers((prev) => {
      const next = { ...prev };
      if (v === undefined || (Array.isArray(v) && v.length === 0) || v === "") delete next[id]; else next[id] = v;
      answersRef.current = next;
      return next;
    });
    queueSave(delay);
  }

  const lastLen = useRef<Record<string, number>>({});
  function onTextInput(id: string, e: React.FormEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const ne = e.nativeEvent as InputEvent;
    const prev = lastLen.current[id] ?? (typeof answers[id] === "string" ? (answers[id] as string).length : 0);
    if (el.dataset.kind === "text" && el.value.length - prev > 80 && ne.inputType !== "insertFromPaste") counters.current.largeInserts++;
    lastLen.current[id] = el.value.length;
    setAnswer(id, el.value.slice(0, 20000), 1500);
  }

  function onCodeKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, id: string) {
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      const el = e.currentTarget, s = el.selectionStart, en = el.selectionEnd;
      el.setRangeText("    ", s, en, "end");
      setAnswer(id, el.value, 1500);
    }
  }

  const bySection = useMemo(() => {
    const m = new Map<string, PaperItem[]>();
    for (const it of p.items) { if (!m.has(it.section)) m.set(it.section, []); m.get(it.section)!.push(it); }
    return m;
  }, [p.items]);
  const secMeta = new Map(p.sections.map((s) => [s.id, s]));
  const total = p.items.length;
  const done = p.items.filter((i) => answered(answers[i.id])).length;
  const numberOf = new Map(p.items.map((it, i) => [it.id, i + 1]));

  const sec = Math.floor(remaining / 1000);
  const mm = String(Math.floor(sec / 60)).padStart(2, "0"), ss = String(sec % 60).padStart(2, "0");
  const tone = sec <= 120 ? "bg-red-600 text-white" : sec <= 600 ? "bg-amber-100 text-amber-800" : "bg-gray-900 text-white";

  return (
    <div className="exam-protected min-h-screen bg-gray-50" style={{ backgroundImage: watermarkUrl(p.watermark, p.serverNow) }}>
      <style>{`
        .exam-protected, .exam-protected * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
        .exam-protected textarea { -webkit-user-select: text; user-select: text; }
        @media print { body * { visibility: hidden !important; } body::after { content: "Çap qadağandır"; visibility: visible; } }
      `}</style>

      {/* Sticky top bar — the timer is always visible */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center gap-3 flex-wrap">
          <div className="font-semibold text-gray-900 truncate max-w-[60%] sm:max-w-[40%]">{p.title}</div>
          <div className="flex-1" />
          {take ? (
            <>
              <span className="text-sm text-gray-500 hidden sm:inline">Cavablanıb: {done}/{total}</span>
              <span className={`text-xs ${saveState === "error" ? "text-red-600 font-semibold" : "text-gray-400"} hidden md:inline`}>
                {saveState === "saving" ? "Saxlanılır…" : saveState === "error" ? "Saxlanmadı, yenidən cəhd…" : savedAt ? `Saxlanıldı ${savedAt}` : ""}
              </span>
              <div className={`font-mono text-xl font-bold tabular-nums px-3 py-1.5 rounded-lg ${tone}`} role="timer" aria-label="Qalan vaxt">
                {mm}:{ss}
              </div>
              <button onClick={() => setConfirmOpen(true)} disabled={submitting} className="btn-primary py-2 px-4">Təhvil ver</button>
            </>
          ) : (
            <span className="text-xs font-medium bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-lg">Yalnız baxış rejimi</span>
          )}
        </div>
        {take && <div className="h-1 bg-gray-100"><div className="h-1 bg-blue-500 transition-all" style={{ width: `${(done / Math.max(1, total)) * 100}%` }} /></div>}
      </header>

      {toast && <div role="status" className="fixed top-20 left-1/2 -translate-x-1/2 z-40 bg-gray-900 text-white text-sm px-4 py-2 rounded-lg shadow-lg">{toast}</div>}

      {/* Cover shown when the student leaves the page or presses a screenshot key */}
      {hidden && (
        <div className="fixed inset-0 z-50 bg-gray-900 flex items-center justify-center p-6">
          <div className="bg-white rounded-xl max-w-md w-full p-6 text-center">
            <h2 className="text-lg font-semibold text-gray-900">Suallar gizlədildi</h2>
            <p className="text-sm text-gray-600 mt-2">İmtahan səhifəsindən çıxdınız və ya screenshot düyməsi basıldı. Bu, müəllimə göstərilir.{take ? " Vaxt dayanmır." : ""}</p>
            <button onClick={() => setHidden(false)} className="btn-primary mt-5 w-full">İmtahana qayıt</button>
          </div>
        </div>
      )}

      <div className={`max-w-6xl mx-auto px-4 py-6 flex gap-6 ${hidden ? "invisible" : ""}`}>
        <aside className="w-52 flex-shrink-0 hidden lg:block">
          <div className="card sticky top-20 max-h-[calc(100vh-6rem)] overflow-auto">
            {[...bySection.entries()].map(([sid, list]) => (
              <div key={sid} className="mb-3">
                <div className="text-xs font-semibold text-gray-500 mb-1.5">{secMeta.get(sid)?.title ?? sid}</div>
                <div className="flex flex-wrap gap-1">
                  {list.map((it) => (
                    <a key={it.id} href={`#q-${it.id}`} className={`w-8 h-8 text-xs rounded-md font-semibold flex items-center justify-center ${answered(answers[it.id]) ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>
                      {numberOf.get(it.id)}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <main className="flex-1 min-w-0 space-y-4">
          {[...bySection.entries()].map(([sid, list]) => (
            <section key={sid} className="space-y-4">
              <div className="pt-2">
                <h2 className="text-lg font-bold text-gray-900">{secMeta.get(sid)?.title ?? sid}</h2>
                {secMeta.get(sid)?.hint && <p className="text-sm text-gray-500">{secMeta.get(sid)!.hint}</p>}
              </div>
              {list.map((it) => {
                const a = answers[it.id];
                const n = numberOf.get(it.id);
                return (
                  <div key={it.id} id={`q-${it.id}`} className="card scroll-mt-24">
                    <div className="flex items-start gap-3">
                      <span className="font-bold text-blue-600">{n}.</span>
                      <div className="flex-1 text-gray-900 text-[15px] leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_code]:bg-gray-100 [&_code]:px-1 [&_code]:rounded" dangerouslySetInnerHTML={{ __html: it.html }} />
                      <span className="text-xs text-gray-500 bg-gray-100 rounded-full px-2 py-0.5 whitespace-nowrap">{it.points} bal</span>
                    </div>
                    {it.code && <pre className="mt-3 bg-slate-900 text-slate-100 text-sm rounded-lg p-4 overflow-auto font-mono leading-relaxed">{it.code}</pre>}

                    {(it.type === "single" || it.type === "multiple") && (
                      <div className="mt-3 space-y-2">
                        {it.type === "multiple" && <p className="text-xs text-indigo-700 bg-indigo-50 inline-block px-2 py-1 rounded">Bir və ya bir neçə variant seçin</p>}
                        {it.options.map((o) => {
                          const sel = Array.isArray(a) ? a.includes(o.id) : a === o.id;
                          return (
                            <label key={o.id} className={`flex items-start gap-3 px-3 py-2.5 rounded-lg border-2 text-sm ${take ? "cursor-pointer" : ""} ${sel ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-white hover:border-blue-200"}`}>
                              <input type={it.type === "single" ? "radio" : "checkbox"} name={`in-${it.id}`} checked={sel} disabled={!take}
                                className="mt-0.5 w-4 h-4"
                                onChange={() => {
                                  if (it.type === "single") setAnswer(it.id, o.id, 300);
                                  else {
                                    const cur = Array.isArray(a) ? a : [];
                                    setAnswer(it.id, cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id], 300);
                                  }
                                }} />
                              <span className="font-mono whitespace-pre-wrap">{o.text}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {(it.type === "text" || it.type === "code") && (take ? (
                      <div className="mt-3">
                        <textarea data-kind={it.type} defaultValue={typeof a === "string" ? a : ""}
                          onInput={(e) => onTextInput(it.id, e)}
                          onKeyDown={it.type === "code" ? (e) => onCodeKeyDown(e, it.id) : undefined}
                          spellCheck={it.type !== "code"} autoComplete="off" autoCorrect="off"
                          placeholder={it.type === "code" ? "// Kodu bura yazın (IDE-dən paste etmək olar)" : "Cavabınızı öz sözlərinizlə yazın"}
                          aria-label={`Sual ${n} cavabı`}
                          className={`w-full border border-gray-300 rounded-lg p-3 text-sm ${it.type === "code" ? "font-mono min-h-[320px] bg-slate-50" : "min-h-[150px]"}`} />
                        <p className="text-xs text-gray-400 mt-1">{it.type === "code" ? "Kod sahəsinə IDE-dən paste etmək olar. Hər paste qeydə alınır." : "Bu sahəyə paste etmək olmur."}</p>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-gray-400 italic">{it.type === "code" ? "Kod yazma tapşırığı" : "Açıq sual"}</p>
                    ))}
                  </div>
                );
              })}
            </section>
          ))}
          {take && (
            <div className="flex justify-end pt-2 pb-16">
              <button onClick={() => setConfirmOpen(true)} disabled={submitting} className="btn-primary px-6 py-3">İmtahanı təhvil ver</button>
            </div>
          )}
        </main>
      </div>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl max-w-sm w-full p-6">
            <h2 className="text-lg font-semibold text-gray-900">İmtahanı bitirirsiniz?</h2>
            <p className="text-sm text-gray-600 mt-2">{done < total ? `${total} sualdan ${done}-i cavablanıb. ${total - done} sual cavabsızdır.` : `Bütün ${total} sual cavablanıb.`}</p>
            <p className="text-xs text-gray-500 mt-2">Təhvil verdikdən sonra cavabları dəyişmək olmayacaq.</p>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setConfirmOpen(false)} className="btn-secondary flex-1">Geri</button>
              <button onClick={() => { setConfirmOpen(false); submit(false); }} disabled={submitting} className="btn-primary flex-1">{submitting ? "Göndərilir…" : "Təhvil ver"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
