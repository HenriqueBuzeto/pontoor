// A rotation is represented by the existing linked day-off/work records.
export const ROTATION_PREFIX = "Rodízio de sábado — ";
export const isSaturdayRotation = (reason: string) => reason.startsWith(ROTATION_PREFIX) || reason.includes(": " + ROTATION_PREFIX);
export function dateValue(key: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(key + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? date : null;
}
export function shiftDate(key: string, days: number) {
  const date = dateValue(key);
  if (!date) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function validRotationDates(saturday: string, dayOff: string) {
  const sat = dateValue(saturday), off = dateValue(dayOff);
  return !!sat && !!off && sat.getUTCDay() === 6 && dayOff >= shiftDate(saturday, -5) && dayOff < saturday;
}
export function rotationToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
