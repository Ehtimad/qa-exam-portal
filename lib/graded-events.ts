// Anti-cheat counters reported by the exam page. Server keeps the max seen per counter,
// so a tampered client can't lower them.
export const EVENT_KEYS = ["focusLost", "copyBlocked", "pasteBlocked", "printScreen", "shortcutBlocked", "codePastes", "codePasteChars", "largeInserts"] as const;
export type Events = Partial<Record<(typeof EVENT_KEYS)[number], number>>;

export function mergeEvents(stored: string, incoming: unknown): Events {
  const cur: Events = JSON.parse(stored || "{}");
  const inc = (incoming && typeof incoming === "object" ? incoming : {}) as Record<string, unknown>;
  for (const k of EVENT_KEYS) {
    const v = inc[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) cur[k] = Math.max(cur[k] ?? 0, Math.min(Math.floor(v), 1_000_000));
  }
  return cur;
}

export const EVENT_LABELS: Record<(typeof EVENT_KEYS)[number], string> = {
  focusLost: "Səhifədən çıxma (tab/pəncərə)",
  copyBlocked: "Kopyalama cəhdi",
  pasteBlocked: "Bloklanmış paste",
  printScreen: "Screenshot düyməsi",
  shortcutBlocked: "Bloklanmış qısayol (print/save/devtools)",
  codePastes: "Kod sahəsinə paste",
  codePasteChars: "Paste edilən kod (simvol)",
  largeInserts: "Birdən böyük mətn əlavəsi",
};
