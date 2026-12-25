// Proctoring signals of one classic exam run, kept as JSON on the session and the attempt.
import { z } from "zod";

export interface Proctor {
  fullscreenExits: number; // left full screen during the exam
  copyAttempts: number;    // copy, cut or right-click on the exam page
  fastAnswers: number[];   // question ids answered within FAST_SECONDS of being shown
  pageExits: number;       // closed or left the exam page while it was running
  otherDevice: number;     // tries to open or save this exam from a second device (server-side)
  closedBy?: ClosedBy;     // how the exam ended when the student did not hand it in
}

/** time: the time limit or the exam's end passed; staff: a teacher or admin stopped it. */
export type ClosedBy = "time" | "staff";
export const closedLabel = (c: ClosedBy | undefined) =>
  c === "time" ? "Vaxt bitdi (avtomatik)" : c === "staff" ? "Müəllim dayandırdı" : "Tələbə təhvil verdi";

/** A first answer sooner than this after the question appears counts as suspiciously fast. */
export const FAST_SECONDS = 3;

export const proctorSchema = z.object({
  fullscreenExits: z.number().int().min(0).max(10000),
  copyAttempts: z.number().int().min(0).max(10000),
  fastAnswers: z.array(z.number().int()).max(1000),
}).partial();

export const EMPTY_PROCTOR: Proctor = { fullscreenExits: 0, copyAttempts: 0, fastAnswers: [], pageExits: 0, otherDevice: 0 };

export function parseProctor(raw: string | null | undefined): Proctor {
  if (!raw) return { ...EMPTY_PROCTOR };
  try {
    const p = JSON.parse(raw);
    return {
      fullscreenExits: Number(p.fullscreenExits) || 0,
      copyAttempts: Number(p.copyAttempts) || 0,
      fastAnswers: Array.isArray(p.fastAnswers) ? p.fastAnswers.filter((x: unknown) => Number.isInteger(x)) : [],
      pageExits: Number(p.pageExits) || 0,
      otherDevice: Number(p.otherDevice) || 0,
      ...(p.closedBy === "time" || p.closedBy === "staff" ? { closedBy: p.closedBy } : {}),
    };
  } catch { return { ...EMPTY_PROCTOR }; }
}

/** Counters never go down: a late or repeated save keeps the larger value. */
export function mergeProctor(a: Proctor, b: Partial<Proctor> | undefined): Proctor {
  if (!b) return a;
  return {
    ...a,
    fullscreenExits: Math.max(a.fullscreenExits, b.fullscreenExits ?? 0),
    copyAttempts: Math.max(a.copyAttempts, b.copyAttempts ?? 0),
    fastAnswers: [...new Set([...a.fastAnswers, ...(b.fastAnswers ?? [])])],
    // counted on the server only: the browser cannot lower or raise it
    pageExits: a.pageExits,
    otherDevice: a.otherDevice,
  };
}

/** Short warnings for staff, empty when nothing stands out. */
export function proctorFlags(p: Proctor, tabSwitches: number, totalQuestions: number): string[] {
  const out: string[] = [];
  if (tabSwitches > 0) out.push(`Tab dəyişmə: ${tabSwitches}×`);
  if (p.fullscreenExits > 0) out.push(`Tam ekrandan çıxma: ${p.fullscreenExits}×`);
  if (p.copyAttempts > 0) out.push(`Kopyalama cəhdi: ${p.copyAttempts}×`);
  if (p.fastAnswers.length > 0) out.push(`Çox sürətli cavab (<${FAST_SECONDS} san): ${p.fastAnswers.length}/${totalQuestions} sual`);
  if (p.pageExits > 0) out.push(`İmtahan səhifəsindən çıxma: ${p.pageExits}×`);
  if (p.otherDevice > 0) out.push(`Başqa cihazdan açma cəhdi: ${p.otherDevice}×`);
  if (p.closedBy) out.push(closedLabel(p.closedBy));
  return out;
}
