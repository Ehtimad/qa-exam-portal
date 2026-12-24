// Dates are shown in Baku time: the server runs in UTC.
export const APP_TZ = "Asia/Baku";

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "–";
  return new Date(d).toLocaleString("az-AZ", {
    timeZone: APP_TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}
