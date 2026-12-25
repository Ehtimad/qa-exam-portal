"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { type Proctor, EMPTY_PROCTOR, FAST_SECONDS } from "@/lib/proctor";

interface DBQuestion {
  id: number;
  text: string;
  type: string;
  options: string[];
  points: number;
}

interface SessionData {
  id: string;
  examId: string | null;
  questionOrder: number[];
  optionOrders: Record<string, number[]>;
  answers: Record<string, number[]>;
  tabSwitches: number;
  elapsedSeconds: number;
  proctor?: Proctor;
}

interface Props {
  session: SessionData;
  questions: DBQuestion[];
  timeLimitMinutes: number | null;
  /** seconds until the server closes the exam (null: no deadline) */
  secondsLeft?: number | null;
  /** staff opened a handed-in exam again for corrections */
  reopened?: boolean;
  examTitle?: string | null;
}

export default function ExamClient({ session, questions, timeLimitMinutes, secondsLeft = null, reopened = false, examTitle }: Props) {
  const router = useRouter();
  // the deadline in this browser's clock, from the seconds the server counted
  const deadline = useRef<number | null>(secondsLeft !== null ? Date.now() + secondsLeft * 1000 : null);
  // the first render shows the server's own number, so server and browser HTML match
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
    const startTime = useRef(Date.now());
  const tabSwitches = useRef(session.tabSwitches);
  const saveTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const heartbeatTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const [answers, setAnswers] = useState<Record<string, number[]>>(session.answers);
  const [current, setCurrent] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [elapsed, setElapsed] = useState(session.elapsedSeconds);
  const [tabWarn, setTabWarn] = useState(false);
  // proctoring: full-screen exits, copy attempts, answers given too fast
  const proctor = useRef<Proctor>({ ...EMPTY_PROCTOR, ...session.proctor, fastAnswers: [...(session.proctor?.fastAnswers ?? [])] });
  const [isFull, setIsFull] = useState(false);
  const [warn, setWarn] = useState("");
  // the exam is open on another device: this one may only look at the notice
  const [locked, setLocked] = useState("");
  const shownAt = useRef(Date.now());

  const questionOrder = session.questionOrder;
  const optionOrders = session.optionOrders;

  // Questions in shuffled order
  const orderedQuestions = questionOrder
    .map((id) => questions.find((q) => q.id === id))
    .filter(Boolean) as DBQuestion[];

  const question = orderedQuestions[current];
  const answeredCount = Object.keys(answers).filter((k) => (answers[k]?.length ?? 0) > 0).length;

  // Options in shuffled display order for current question
  const optionOrder = question ? (optionOrders[String(question.id)] ?? Array.from({ length: question.options.length }, (_, i) => i)) : [];
  const displayOptions = optionOrder.map((oi) => question?.options[oi] ?? "");

  // Answered display indices for current question (stored in display-space)
  const answered = answers[String(question?.id)] ?? [];

  // a new question starts its own clock
  useEffect(() => { shownAt.current = Date.now(); }, [current]);

  function toggleAnswer(displayIdx: number) {
    if (!question) return;
    const qId = String(question.id);
    // the first answer sooner than FAST_SECONDS after the question appeared
    if (!(answers[qId]?.length) && Date.now() - shownAt.current < FAST_SECONDS * 1000
        && !proctor.current.fastAnswers.includes(question.id)) {
      proctor.current.fastAnswers.push(question.id);
    }
    setAnswers((prev) => {
      const cur = prev[qId] ?? [];
      if (question.type === "single") return { ...prev, [qId]: [displayIdx] };
      if (cur.includes(displayIdx)) return { ...prev, [qId]: cur.filter((i) => i !== displayIdx) };
      return { ...prev, [qId]: [...cur, displayIdx] };
    });
  }

  // Latest answers and time, read by the timers and page-leave handlers
  // (a closure would keep the values from the moment the page opened).
  const answersRef = useRef(answers);
  const elapsedRef = useRef(elapsed);
  answersRef.current = answers;
  elapsedRef.current = elapsed;

  const saveBody = (left = false) => JSON.stringify({
    answers: answersRef.current, tabSwitches: tabSwitches.current, elapsedSeconds: elapsedRef.current,
    proctor: proctor.current, ...(left ? { left: true } : {}),
  });

  // the exam was closed on the server (time over, or the teacher stopped it): show the result
  const closedRef = useRef(false);
  const onClosed = useCallback((attemptId: string | null) => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    router.push(attemptId ? `/dashboard/results/${attemptId}?closed=1` : "/dashboard");
    router.refresh();
  }, [router]);

  const lock = useCallback((msg?: string) => {
    closedRef.current = true;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    setLocked(msg || "Bu imtahan başqa cihazda açılıb.");
  }, []);

  // bind the exam to this device on opening (a second device gets the notice)
  useEffect(() => {
    fetch("/api/exam/claim", { method: "POST" }).then(async (r) => {
      if (r.status === 423) lock((await r.json().catch(() => null))?.error);
    }).catch(() => {});
  }, [lock]);

  // Saves answers and the time used so far, so the exam continues where it stopped.
  const doSave = useCallback(async (left = false) => {
    if (closedRef.current) return;
    const res = await fetch("/api/exam/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: saveBody(left),
      keepalive: true,
    }).catch(() => null);
    if (!res || left) return;
    const d = await res.json().catch(() => null);
    if (res.status === 423) { lock(d?.error); return; }
    if (d?.closed) { onClosed(d.attemptId ?? null); return; }
    // keep the clock in step with the server (sleep, a changed computer clock)
    if (typeof d?.secondsLeft === "number") deadline.current = Date.now() + d.secondsLeft * 1000;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // save soon after every answer change
  useEffect(() => {
    const t = setTimeout(() => doSave(), 1500);
    return () => clearTimeout(t);
  }, [answers, doSave]);

  // save when the page is closed or reloaded
  useEffect(() => {
    const onLeave = () => {
      if (closedRef.current) return;
      navigator.sendBeacon?.("/api/exam/save", new Blob([saveBody(true)], { type: "application/json" }));
    };
    window.addEventListener("pagehide", onLeave);
    return () => window.removeEventListener("pagehide", onLeave);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveTimer.current = setInterval(() => doSave(), 15_000);
    heartbeatTimer.current = setInterval(() => {
      fetch("/api/user/heartbeat", { method: "POST" }).catch(() => {});
    }, 60_000);
    return () => {
      if (saveTimer.current) clearInterval(saveTimer.current);
      if (heartbeatTimer.current) clearInterval(heartbeatTimer.current);
    };
  }, [doSave]);

  // Tab-switch detection
  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) {
        tabSwitches.current += 1;
        setTabWarn(true);
        setTimeout(() => setTabWarn(false), 3000);
        doSave();
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [doSave]);

  const flash = (text: string) => { setWarn(text); setTimeout(() => setWarn(""), 3000); };

  // Full screen: asked for on the first click (browsers allow it only after one),
  // every exit afterwards is counted
  const enterFull = useCallback(() => {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);
  useEffect(() => {
    let wasFull = !!document.fullscreenElement;
    const onChange = () => {
      const now = !!document.fullscreenElement;
      setIsFull(now);
      if (wasFull && !now) {
        proctor.current.fullscreenExits += 1;
        flash(`Tam ekrandan çıxdınız! Qeyd edildi (${proctor.current.fullscreenExits}×)`);
        doSave();
      }
      wasFull = now;
    };
    const firstClick = () => enterFull();
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("pointerdown", firstClick, { once: true });
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("pointerdown", firstClick);
    };
  }, [doSave, enterFull]);

  // Copy, cut and the right-click menu are blocked and counted
  useEffect(() => {
    const onCopy = (e: Event) => {
      e.preventDefault();
      proctor.current.copyAttempts += 1;
      flash(`Kopyalamaq olmaz! Cəhd qeyd edildi (${proctor.current.copyAttempts}×)`);
      doSave();
    };
    for (const ev of ["copy", "cut", "contextmenu"]) document.addEventListener(ev, onCopy);
    return () => { for (const ev of ["copy", "cut", "contextmenu"]) document.removeEventListener(ev, onCopy); };
  }, [doSave]);

  // Timer — increments from resumed elapsedSeconds
  useEffect(() => {
    const base = session.elapsedSeconds;
    startTime.current = Date.now() - base * 1000;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startTime.current) / 1000)), 1000);
    return () => clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-submit when the deadline is reached (the server closes it anyway)
  const autoSent = useRef(false);
  useEffect(() => {
    if (deadline.current === null || autoSent.current) return;
    if (Date.now() >= deadline.current) {
      autoSent.current = true;
      handleSubmit();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed]);

  async function handleSubmit() {
    setSubmitting(true);
    setSubmitError("");
    if (saveTimer.current) clearInterval(saveTimer.current);

    const duration = elapsedRef.current;

    const res = await fetch("/api/exam/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers, tabSwitches: tabSwitches.current, duration, proctor: proctor.current }),
    }).catch(() => null);

    if (!res) { setSubmitError("İnternet bağlantısı yoxdur. Yenidən cəhd edin."); setSubmitting(false); autoSent.current = false; return; }
    if (res.status === 423) { lock((await res.json().catch(() => null))?.error); return; }
    if (res.status === 409) {
      // already closed on the server (time over or stopped): go to the result
      const d = await fetch("/api/exam/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: saveBody() })
        .then((r) => r.json()).catch(() => null);
      closedRef.current = false;
      onClosed(d?.attemptId ?? null);
      return;
    }
    if (res.ok) {
      closedRef.current = true;
      const data = await res.json();
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      router.push(`/dashboard/results/${data.attemptId}`);
      router.refresh();
    } else {
      const d = await res.json();
      setSubmitError(d.error ?? "Göndərmə xətası");
      setSubmitting(false);
    }
  }

  // Leave now and continue later: answers and the remaining time are kept,
  // the clock stands still until the student opens the exam again.
  async function handleExit() {
    const left = deadline.current !== null ? Math.max(0, Math.floor((deadline.current - Date.now()) / 1000)) : null;
    const msg = left !== null
      ? `İmtahandan çıxmaq istəyirsiniz? Cavablarınız saxlanılır, amma VAXT DAYANMIR: ${Math.floor(left / 60)} dəqiqə sonra imtahan özü bağlanacaq. Çıxışınız müəllimə görünür.`
      : "İmtahandan çıxmaq istəyirsiniz? Cavablarınız saxlanılır, sonra davam edə bilərsiniz. Çıxışınız müəllimə görünür.";
    if (!confirm(msg)) return;
    if (saveTimer.current) clearInterval(saveTimer.current);
    await doSave();
    await doSave(true);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    router.push("/dashboard");
    router.refresh();
  }

  // Time display
  let timeDisplay: string;
  let timeColor = "text-blue-600";
  if (deadline.current !== null) {
    const remaining = mounted ? Math.max(0, Math.floor((deadline.current - Date.now()) / 1000)) : (secondsLeft ?? 0);
    const m = String(Math.floor(remaining / 60)).padStart(2, "0");
    const s = String(remaining % 60).padStart(2, "0");
    timeDisplay = `${m}:${s}`;
    if (remaining < 300) timeColor = "text-red-600 font-bold";
    else if (remaining < 600) timeColor = "text-amber-600";
  } else {
    const m = String(Math.floor(elapsed / 60)).padStart(2, "0");
    const s = String(elapsed % 60).padStart(2, "0");
    timeDisplay = `${m}:${s}`;
  }

  if (locked) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="card max-w-md text-center">
        <p className="text-lg font-semibold text-red-700 mb-2">İmtahan başqa cihazda açıqdır</p>
        <p className="text-sm text-gray-600 mb-4">{locked}</p>
        <p className="text-xs text-gray-400 mb-4">Bu cəhd müəllimə görünür.</p>
        <button onClick={() => { router.push("/dashboard"); router.refresh(); }} className="btn-primary">Kabinetə qayıt</button>
      </div>
    </div>
  );
  if (!question) return <div className="p-8 text-center text-gray-500">Suallar yüklənir...</div>;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col select-none">
      {warn && !tabWarn && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-red-600 text-white text-center py-2 text-sm font-medium">{warn}</div>
      )}
      {tabWarn && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-red-600 text-white text-center py-2 text-sm font-medium">
          Tab dəyişdirildi! Cəhd qeyd edildi ({tabSwitches.current}×)
        </div>
      )}

      <header className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="font-semibold text-gray-900 truncate min-w-0 flex-1 basis-full sm:basis-auto">
            {examTitle || "QA İmtahan"}
            {reopened && <span className="ml-2 align-middle text-xs font-medium text-amber-800 bg-amber-100 px-2 py-0.5 rounded">Müəllim yenidən açıb: cavabları dəyişib yenidən təhvil verin</span>}
          </div>
          <div className="flex items-center gap-2 sm:gap-4 text-sm w-full sm:w-auto">
            <span className="text-gray-500 whitespace-nowrap">{answeredCount}/{orderedQuestions.length}<span className="hidden sm:inline"> cavablandı</span></span>
            {deadline.current !== null && (
              <span className="text-xs text-gray-400 hidden sm:inline">Qalan vaxt:</span>
            )}
            <span className={`font-mono font-medium tabular-nums ${timeColor}`}>{timeDisplay}</span>
            {tabSwitches.current > 0 && (
              <span className="text-xs text-red-500 bg-red-50 px-2 py-0.5 rounded whitespace-nowrap">
                Tab: {tabSwitches.current}×
              </span>
            )}
            <div className="flex items-center gap-2 ml-auto">
              {!isFull && (
                <button onClick={enterFull} className="btn-secondary py-1.5 px-3 text-xs whitespace-nowrap" title="İmtahan tam ekranda keçirilir">⛶ Tam ekran</button>
              )}
              <button onClick={handleExit} className="btn-secondary py-1.5 px-3 text-xs whitespace-nowrap">Sonra davam et</button>
              <button onClick={handleSubmit} disabled={submitting} className="btn-primary py-2 px-4 sm:px-5">
                {submitting ? "Göndərilir..." : "Bitir"}
              </button>
            </div>
          </div>
        </div>
        <div className="max-w-6xl mx-auto mt-2">
          <div className="w-full bg-gray-100 rounded-full h-1.5">
            <div className="bg-blue-500 h-1.5 rounded-full transition-all"
              style={{ width: `${(answeredCount / orderedQuestions.length) * 100}%` }} />
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto w-full px-4 py-6 flex gap-6 flex-1">
        {/* Question navigator */}
        <aside className="w-56 flex-shrink-0 hidden lg:block">
          <div className="card sticky top-24">
            <h3 className="font-semibold text-gray-900 text-sm mb-3">Suallar</h3>
            <div className="flex flex-wrap gap-1">
              {orderedQuestions.map((q, idx) => {
                const isAnswered = (answers[String(q.id)]?.length ?? 0) > 0;
                const isCurrent = idx === current;
                return (
                  <button key={q.id} onClick={() => setCurrent(idx)}
                    className={`w-7 h-7 text-xs rounded font-medium transition-colors ${
                      isCurrent ? "bg-blue-600 text-white"
                        : isAnswered ? "bg-green-100 text-green-700 hover:bg-green-200"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}>
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0">
          <div className="card">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                Sual {current + 1} / {orderedQuestions.length}
              </span>
              <span className="text-xs text-gray-400">{question.points} bal</span>
            </div>

            <div className="flex items-baseline gap-2 mt-3 mb-5 select-none" onCopy={(e) => e.preventDefault()}>
              <span className="text-lg font-semibold text-gray-400 min-w-[2rem]">{current + 1}.</span>
              <h2 className="text-base font-medium text-gray-900 leading-relaxed">{question.text}</h2>
            </div>

            {question.type === "multiple" && (
              <p className="text-xs text-indigo-600 bg-indigo-50 px-3 py-1.5 rounded-lg mb-4 font-medium">
                Birdən çox cavab seçin
              </p>
            )}

            <div className="space-y-2.5 select-none" onCopy={(e) => e.preventDefault()}>
              {displayOptions.map((option, displayIdx) => {
                const isSelected = answered.includes(displayIdx);
                return (
                  <button key={displayIdx} onClick={() => toggleAnswer(displayIdx)}
                    className={`w-full text-left px-4 py-3 rounded-lg border-2 transition-all text-sm ${
                      isSelected
                        ? "border-blue-500 bg-blue-50 text-blue-900"
                        : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/50 text-gray-800"
                    }`}>
                    <div className="flex items-start gap-3">
                      <span className={`flex-shrink-0 w-5 h-5 rounded-${question.type === "single" ? "full" : "md"} border-2 flex items-center justify-center mt-0.5 transition-colors ${
                        isSelected ? "border-blue-500 bg-blue-500" : "border-gray-300 bg-white"
                      }`}>
                        {isSelected && (
                          <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 12 12">
                            <path d="M3.707 5.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4a1 1 0 00-1.414-1.414L5 6.586 3.707 5.293z" />
                          </svg>
                        )}
                      </span>
                      <span>{option}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between mt-4">
            <button onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={current === 0} className="btn-secondary">
              ← Əvvəlki
            </button>
            {current < orderedQuestions.length - 1 ? (
              <button onClick={() => setCurrent((c) => c + 1)} className="btn-primary">Növbəti →</button>
            ) : (
              <button onClick={handleSubmit} disabled={submitting} className="btn-primary bg-green-600 hover:bg-green-700">
                {submitting ? "Göndərilir..." : "İmtahanı Bitir ✓"}
              </button>
            )}
          </div>

          {submitError && <p className="text-red-600 text-sm mt-3 text-center">{submitError}</p>}

          <div className="lg:hidden mt-6 card">
            <h3 className="font-semibold text-gray-900 text-sm mb-3">
              Sual naviqatoru ({answeredCount}/{orderedQuestions.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {orderedQuestions.map((q, idx) => {
                const isAnswered = (answers[String(q.id)]?.length ?? 0) > 0;
                const isCurrent = idx === current;
                return (
                  <button key={q.id} onClick={() => setCurrent(idx)}
                    className={`w-8 h-8 text-xs rounded font-medium transition-colors ${
                      isCurrent ? "bg-blue-600 text-white"
                        : isAnswered ? "bg-green-100 text-green-700"
                        : "bg-gray-100 text-gray-600"
                    }`}>
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
