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
  const name = tenant.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return tenant.slug === "otica-renata" || tenant.slug.startsWith("otica-renata-") ||
    name === "otica renata" || name === "otica renata - colina" || name === "otica renata - jaborandi";
}

function inMinutes(value: number | null | undefined, fallback: number) {
  if (value == null || value <= 0) return fallback;
  // Older schedule rows may use hours; current rows store minutes.
  return value <= 24 ? value * 60 : value;
}

export function isStandardSchedule(base: BaseSchedule | null | undefined) {
  if (!base) return true;
  if (["partial", "scale_12x36", "scale_6x1", "flexible", "remote", "custom"].includes(base.type)) return false;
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
    entryTime: "08:00", breakStart: "12:00", breakEnd: phaseTwo ? "14:00" : "13:36", exitTime: "18:00",
  };
}

export function resolveBaseDay(date: string, policy: PolicyView | null, base?: BaseSchedule | null) {
  const weekday = new Date(date + "T12:00:00Z").getUTCDay();
  const workDays = policy?.workDays ?? base?.workDays ?? [1, 2, 3, 4, 5];
  const isWorkDay = workDays.includes(weekday);
  const minutes = isWorkDay ? (policy?.dailyMinutes ?? inMinutes(base?.dailyHours, 480)) : 0;
  return { isWorkDay, minutes, workDays, entryTime: policy?.entryTime ?? base?.entryTime,
    exitTime: policy?.exitTime ?? base?.exitTime, breakStart: policy?.breakStart ?? base?.breakStart,
    breakEnd: policy?.breakEnd ?? base?.breakEnd, breakMinutes: policy?.breakMinutes ?? base?.breakMinutes };
}
