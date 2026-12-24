// Dates are shown in Baku time: the server runs in UTC.
export const APP_TZ = "Asia/Baku";

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "–";
  return new Date(d).toLocaleString("az-AZ", {
    timeZone: APP_TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function fmtDateLong(d: Date | string): string {
  return new Date(d).toLocaleDateString("az-AZ", { timeZone: APP_TZ, day: "numeric", month: "long", year: "numeric" });
}

export function fmtDuration(sec: number | null | undefined): string {
  if (!sec) return "–";
  const m = Math.floor(sec / 60), s = sec % 60;
  return m > 0 ? `${m} dəq ${s} san` : `${s} san`;
}

/** DD.MM.YYYY in Baku time, built from parts so server and browser print the same text. */
export function fmtDate(d: Date | string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: APP_TZ, day: "2-digit", month: "2-digit", year: "numeric" })
    .formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year}`;
}
