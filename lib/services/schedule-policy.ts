// Shared, browser-safe resolution of contractual schedules and published policies.
// The company rollout is deliberately scoped to the Ótica Renata tenant.
export type BaseSchedule = {
  id: string;
  type: string;
  dailyHours: number | null;
  weeklyHours: number | null;
  workDays: number[] | null;
  entryTime: string | null;
  exitTime: string | null;
  breakStart: string | null;
  breakEnd: string | null;
  breakMinutes: number | null;
};

export type PolicyView = {
  workScheduleId: string | null;
  name: string;
  status: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  dailyMinutes: number;
  weeklyMinutes: number;
  breakMinutes: number;
  workDays: number[];
  entryTime: string | null;
  exitTime: string | null;
  breakStart: string | null;
  breakEnd: string | null;
};

export function isRenataRollout(tenant: { slug: string; name: string } | null | undefined) {
  if (!tenant) return false;
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const name = normalize(tenant.name);
  const slug = normalize(tenant.slug);
  return [name, slug].some(value => value === "otica renata" || value.startsWith("otica renata "));
}

function inMinutes(value: number | null | undefined, fallback: number) {
  if (value == null || value <= 0) return fallback;
  // Older schedule rows may use hours; current rows store minutes.
  return value <= 24 ? value * 60 : value;
}

export function isStandardSchedule(base: BaseSchedule | null | undefined) {
  if (!base) return true;
  if (["partial", "scale_12x36", "flexible", "remote", "custom"].includes(base.type)) return false;
  if (inMinutes(base.dailyHours, 480) < 480) return false;
  if (base.weeklyHours != null && (base.weeklyHours <= 60 ? base.weeklyHours * 60 : base.weeklyHours) < 2400) return false;
  return true;
}

export function resolveSchedulePolicy(
  policies: PolicyView[], date: string, base: BaseSchedule | null | undefined, renataRollout: boolean,
): PolicyView | null {
  const valid = policies.filter(p => p.status === "published" && p.effectiveFrom <= date &&
    (!p.effectiveTo || p.effectiveTo >= date))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const exact = base ? valid.find(p => p.workScheduleId === base.id) : undefined;
  if (exact) return exact;
  if (!isStandardSchedule(base)) return null;
  const global = valid.find(p => !p.workScheduleId);
  if (global) return global;
  if (!renataRollout || date < "2027-01-01") return null;

  const phaseTwo = date >= "2027-12-16";
  const toMinutes = (value: string | null | undefined) => {
    const match = value?.match(/^(\d{1,2}):(\d{2})/);
    if (!match) return null;
    const h = Number(match[1]), m = Number(match[2]);
    return h >= 0 && h < 24 && m >= 0 && m < 60 ? h * 60 + m : null;
  };
  const asTime = (minutes: number) => String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
  // Preserve the existing start time where a same-day ten-hour shift is possible.
  const legacyEntry = toMinutes(base?.entryTime);
  const start = legacyEntry != null && legacyEntry + 600 < 1440 ? legacyEntry : 480;
  const interval = phaseTwo ? 120 : 96;
  const legacyBreak = toMinutes(base?.breakStart);
  const lunch = legacyBreak != null && legacyBreak > start && legacyBreak + interval < start + 600
    ? legacyBreak : start + 240;
  // Keep explicit policies authoritative. This fallback does not insert rows,
  // change historical records, or create automatic exceptions/compensations.
  return {
    workScheduleId: base?.id ?? null,
    name: phaseTwo ? "Padrão empresarial 5x2 · 40h" : "Padrão empresarial 5x2 · 42h",
    status: "published",
    effectiveFrom: phaseTwo ? "2027-12-16" : "2027-01-01",
    effectiveTo: phaseTwo ? null : "2027-12-15",
    dailyMinutes: phaseTwo ? 480 : 504,
    weeklyMinutes: phaseTwo ? 2400 : 2520,
    breakMinutes: phaseTwo ? 120 : 96,
    workDays: [1, 2, 3, 4, 5],
    entryTime: asTime(start), breakStart: asTime(lunch), breakEnd: asTime(lunch + interval), exitTime: asTime(start + 600),
  };
}

export function resolveBaseDay(date: string, policy: PolicyView | null, base?: BaseSchedule | null) {
  const weekday = new Date(date + "T12:00:00Z").getUTCDay();
  const workDays = policy?.workDays ?? base?.workDays ?? [1, 2, 3, 4, 5, 6];
  const isWorkDay = workDays.includes(weekday);
  // Outside a published or company policy, preserve the original point-engine defaults.
  const minutes = isWorkDay ? (policy?.dailyMinutes ?? base?.dailyHours ?? (weekday === 6 ? 240 : 480)) : 0;
  return { isWorkDay, minutes, workDays, entryTime: policy?.entryTime ?? base?.entryTime,
    exitTime: policy?.exitTime ?? base?.exitTime, breakStart: policy?.breakStart ?? base?.breakStart,
    breakEnd: policy?.breakEnd ?? base?.breakEnd, breakMinutes: policy?.breakMinutes ?? base?.breakMinutes };
}
