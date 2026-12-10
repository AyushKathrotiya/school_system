const TZ = "Asia/Kolkata";

/** Today's date in India as YYYY-MM-DD. */
export function todayIST(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Hour of day (0-23) in India. */
export function hourIST(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(now));
}

export function isSunday(isoDate: string): boolean {
  return new Date(`${isoDate}T12:00:00+05:30`).getUTCDay() === 0;
}

/** Start of the current academic year range helper: YYYY-MM-DD strings compare correctly. */
export function className(grade: string, section: string) {
  return `${grade}-${section}`;
}
