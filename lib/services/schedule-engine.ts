import { and, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { periodClosures, workSchedules } from "@/lib/db/schema";
import { getEmployeeById } from "@/lib/repositories/employees";
import { resolveBaseDay } from "@/lib/services/schedule-policy";
import { isOnVacation } from "@/lib/repositories/vacations";
import {
  getEffectiveSchedulePolicyForDate,
  listScheduleOverrides,
} from "@/lib/repositories/schedules";

export function parseTimeToMinutes(hhmm?: string | null): number | null {
  if (!hhmm) return null;
  const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

export function computeMinutesFromTimes(
  entry?: string | null,
  exit?: string | null,
  breakStart?: string | null,
  breakEnd?: string | null
): number {
  const e = parseTimeToMinutes(entry);
  const s = parseTimeToMinutes(exit);
  if (e === null || s === null || s <= e) return 0;
  let total = s - e;
  const bs = parseTimeToMinutes(breakStart);
  const be = parseTimeToMinutes(breakEnd);
  if (bs !== null && be !== null && be > bs) {
    total = Math.max(0, total - (be - bs));
  }
  return total;
}

export function formatMinutesAsHHMM(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h}h${String(m).padStart(2, "0")}`;
}

export type OverrideValidationInput = {
  tenantId: string;
  employeeId: string;
  overrideDate: string; // YYYY-MM-DD (data da folga ou alteração)
  linkedDate?: string | null; // YYYY-MM-DD (data da compensação, se houver)
  overrideType: "day_off_compensated" | "day_off_granted" | "compensatory_work" | "rest_exchange";
  plannedMinutes: number;
  remainingTreatment?: string | null;
  collectiveAgreement?: string | null;
  targetStatus: "draft" | "published";
};

export type OverrideValidationResult = {
  validForDraft: boolean;
  validForPublish: boolean;
  errors: string[];
  warnings: string[];
  normalMinutes: number;
  remainingMinutes: number;
};

function getWeekSundayKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay(); // 0=Dom..6=Sáb
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return dt.toISOString().slice(0, 10);
}

export async function validateScheduleOverride(
  input: OverrideValidationInput
): Promise<OverrideValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.overrideDate)) {
    errors.push("Data principal inválida.");
  }

  const employee = await getEmployeeById(input.tenantId, input.employeeId);
  if (!employee) errors.push("Colaborador não encontrado.");
  const scheduleId = employee?.workScheduleId ?? null;
  const policy = await getEffectiveSchedulePolicyForDate(input.tenantId, input.overrideDate, scheduleId);
  const [base] = scheduleId
    ? await getDb().select().from(workSchedules).where(and(eq(workSchedules.tenantId, input.tenantId), eq(workSchedules.id, scheduleId))).limit(1)
    : [];
  const normalMinutes = resolveBaseDay(input.overrideDate, policy, base).minutes;

  const onVacation = await isOnVacation(input.tenantId, input.employeeId, input.overrideDate);
  if (onVacation) {
    errors.push(`Conflito: colaborador possui férias registradas em ${input.overrideDate}.`);
  }

  // Proteção de competência fechada (period_closures)
  const db = getDb();
  const [closedPeriod] = await db
    .select({ id: periodClosures.id })
    .from(periodClosures)
    .where(
      and(
        eq(periodClosures.tenantId, input.tenantId),
        lte(periodClosures.periodStart, input.overrideDate),
        gte(periodClosures.periodEnd, input.overrideDate),
        isNotNull(periodClosures.closedAt),
        isNull(periodClosures.reopenedAt)
      )
    )
    .limit(1);
  if (closedPeriod) {
    errors.push(`Competência fechada: não é permitido alterar escala na data ${input.overrideDate}.`);
  }

  const existing = await listScheduleOverrides(input.tenantId, {
    employeeId: input.employeeId,
    startDate: input.overrideDate,
    endDate: input.overrideDate,
  });
  if (existing.length > 0) {
    errors.push(`Já existe uma alteração de escala ativa para ${input.overrideDate}.`);
  }

  let remainingMinutes = 0;
  if (input.overrideType === "day_off_compensated" || input.overrideType === "rest_exchange") {
    if (!input.linkedDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.linkedDate)) {
      errors.push("Informe a data vinculada de compensação.");
    } else {
      if (input.linkedDate === input.overrideDate) {
        errors.push("A data de compensação não pode ser igual à data da folga.");
      }

      const linkedVacation = await isOnVacation(input.tenantId, input.employeeId, input.linkedDate);
      if (linkedVacation) {
        errors.push(`Conflito: colaborador possui férias registradas na data vinculada (${input.linkedDate}).`);
      }

      const existingLinked = await listScheduleOverrides(input.tenantId, {
        employeeId: input.employeeId,
        startDate: input.linkedDate,
        endDate: input.linkedDate,
      });
      if (existingLinked.length > 0) {
        errors.push(`Já existe alteração de escala ativa na data vinculada (${input.linkedDate}).`);
      }

      // Verifica se a compensação cruza semanas diferentes (ex: sábado 06/02 -> terça 09/02)
      const weekOverride = getWeekSundayKey(input.overrideDate);
      const weekLinked = getWeekSundayKey(input.linkedDate);
      if (weekOverride !== weekLinked) {
        warnings.push(
          "Compensação entre semanas distintas (1ª semana com 6 dias de trabalho e 1 repouso; 2ª semana com 4 dias). Exige instrumento coletivo válido."
        );
        if (input.targetStatus === "published" && !input.collectiveAgreement?.trim()) {
          errors.push(
            "Para publicar compensação entre semanas distintas, informe o fundamento / instrumento coletivo aplicável."
          );
        }
      }

      // Compensação parcial
      remainingMinutes = Math.max(0, normalMinutes - input.plannedMinutes);
      if (remainingMinutes > 0) {
        warnings.push(
          `Compensação parcial: ${formatMinutesAsHHMM(input.plannedMinutes)} previstas contra ${formatMinutesAsHHMM(
            normalMinutes
          )} da jornada habitual (diferença de ${formatMinutesAsHHMM(remainingMinutes)}).`
        );
        if (input.targetStatus === "published" && !input.remainingTreatment) {
          errors.push(
            "Defina o tratamento das horas restantes (dispensa remunerada, compensação futura ou banco de horas)."
          );
        }
      }
    }
  }

  return {
    validForDraft: errors.filter((e) => !e.includes("Para publicar")).length === 0,
    validForPublish: errors.length === 0,
    errors,
    warnings,
    normalMinutes,
    remainingMinutes,
  };
}
