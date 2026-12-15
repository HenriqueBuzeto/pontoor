"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { getCurrentUser } from "@/lib/auth/server";
import { isAdmin } from "@/lib/auth/is-admin";
import {
  createSchedulePolicy,
  deleteSchedulePolicy,
  createScheduleOverride,
  getScheduleOverrideById,
  listScheduleOverrides,
  updateScheduleOverrideStatus,
  acknowledgeScheduleOverride,
} from "@/lib/repositories/schedules";
import {
  computeMinutesFromTimes,
  validateScheduleOverride,
} from "@/lib/services/schedule-engine";
import { recalculateDay } from "@/lib/services/time-calculation";

export type EscalaActionState = {
  error?: string;
  success?: boolean;
  message?: string;
  warnings?: string[];
};

function revalidateAll() {
  revalidatePath("/app/admin/escalas");
  revalidatePath("/app/banco-horas");
  revalidatePath("/app/admin/banco-horas");
  revalidatePath("/app/espelho");
  revalidatePath("/app");
}

async function logScheduleAudit(
  tenantId: string,
  userId: string,
  action: string,
  entity: string,
  entityId: string,
  oldValues: Record<string, unknown> | null,
  newValues: Record<string, unknown> | null
) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      tenantId,
      userId,
      action,
      entity,
      entityId,
      before: oldValues,
      after: newValues,
    });
  } catch (e) {
    console.error("[escalas] audit log failed", e);
  }
}

export async function createSchedulePolicyAction(
  _prev: EscalaActionState,
  formData: FormData
): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user) return { error: "Sem acesso." };
  if (!(await isAdmin())) return { error: "Sem permissão. Apenas administradores podem alterar escalas." };

  const name = (formData.get("name") as string | null)?.trim() ?? "";
  const pattern = (formData.get("pattern") as string | null)?.trim() || "5x2";
  const effectiveFrom = (formData.get("effectiveFrom") as string | null)?.trim() ?? "";
  const effectiveTo = (formData.get("effectiveTo") as string | null)?.trim() || null;
  const entryTime = (formData.get("entryTime") as string | null)?.trim() || "08:00";
  const breakStart = (formData.get("breakStart") as string | null)?.trim() || "12:00";
  const breakEnd = (formData.get("breakEnd") as string | null)?.trim() || "13:36";
  const exitTime = (formData.get("exitTime") as string | null)?.trim() || "18:00";
  const legalBasis = (formData.get("legalBasis") as string | null)?.trim() || null;

  if (!name || !effectiveFrom) {
    return { error: "Informe o nome e a data de início da vigência." };
  }

  const dailyMinutes = computeMinutesFromTimes(entryTime, exitTime, breakStart, breakEnd);
  if (dailyMinutes <= 0) {
    return { error: "Horários inválidos para cálculo da jornada diária." };
  }

  const breakMinutes = computeMinutesFromTimes(breakStart, breakEnd);
  const workDays = [1, 2, 3, 4, 5];
  const weeklyMinutes = dailyMinutes * workDays.length;

  await createSchedulePolicy({
    tenantId,
    name,
    pattern,
    effectiveFrom,
    effectiveTo,
    dailyMinutes,
    weeklyMinutes,
    breakMinutes,
    entryTime,
    breakStart,
    breakEnd,
    exitTime,
    workDays,
    legalBasis,
    status: "published",
    createdById: user.id,
  });

  revalidateAll();
  return { success: true, message: "Vigência de escala cadastrada e publicada." };
}

export async function deleteSchedulePolicyAction(id: string): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  if (!tenantId || !(await isAdmin())) return { error: "Sem permissão." };
  await deleteSchedulePolicy(tenantId, id);
  revalidateAll();
  return { success: true, message: "Vigência removida." };
}

export async function createScheduleOverrideAction(
  _prev: EscalaActionState,
  formData: FormData
): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user) return { error: "Sem acesso." };
  if (!(await isAdmin())) return { error: "Sem permissão. Apenas administradores podem alterar escalas." };

  const employeeId = (formData.get("employeeId") as string | null)?.trim() ?? "";
  const overrideType = (formData.get("overrideType") as
    | "day_off_compensated"
    | "day_off_granted"
    | "compensatory_work"
    | "rest_exchange") || "day_off_compensated";
  const overrideDate = (formData.get("overrideDate") as string | null)?.trim() ?? "";
  const linkedDate = (formData.get("linkedDate") as string | null)?.trim() || null;
  const entryTime = (formData.get("entryTime") as string | null)?.trim() || null;
  const breakStart = (formData.get("breakStart") as string | null)?.trim() || null;
  const breakEnd = (formData.get("breakEnd") as string | null)?.trim() || null;
  const exitTime = (formData.get("exitTime") as string | null)?.trim() || null;
  const remainingTreatment = (formData.get("remainingTreatment") as string | null)?.trim() || null;
  const reason = (formData.get("reason") as string | null)?.trim() ?? "";
  const collectiveAgreement = (formData.get("collectiveAgreement") as string | null)?.trim() || null;
  const targetStatus = (formData.get("targetStatus") as "draft" | "published") || "draft";

  if (!employeeId) return { error: "Selecione o colaborador." };
  if (!reason) return { error: "Informe o motivo da alteração." };

  const plannedMinutes =
    overrideType === "day_off_granted"
      ? 0
      : computeMinutesFromTimes(entryTime, exitTime, breakStart, breakEnd);

  if (
    (overrideType === "day_off_compensated" || overrideType === "rest_exchange") &&
    plannedMinutes <= 0
  ) {
    return { error: "Informe os horários válidos de trabalho na data de compensação." };
  }

  const validation = await validateScheduleOverride({
    tenantId,
    employeeId,
    overrideDate,
    linkedDate,
    overrideType,
    plannedMinutes,
    remainingTreatment,
    collectiveAgreement,
    targetStatus,
  });

  if (targetStatus === "published" && !validation.validForPublish) {
    return { error: validation.errors.join(" "), warnings: validation.warnings };
  }
  if (targetStatus === "draft" && !validation.validForDraft) {
    return { error: validation.errors.join(" "), warnings: validation.warnings };
  }

  // Cria o registro principal (folga ou alteração)
  await createScheduleOverride({
    tenantId,
    employeeId,
    overrideDate,
    linkedDate,
    overrideType,
    plannedMinutes: overrideType === "day_off_compensated" || overrideType === "day_off_granted" ? 0 : plannedMinutes,
    normalMinutes: validation.normalMinutes,
    remainingMinutes: validation.remainingMinutes,
    remainingTreatment,
    entryTime: overrideType === "day_off_compensated" ? entryTime : null,
    breakStart: overrideType === "day_off_compensated" ? breakStart : null,
    breakEnd: overrideType === "day_off_compensated" ? breakEnd : null,
    exitTime: overrideType === "day_off_compensated" ? exitTime : null,
    reason,
    collectiveAgreement,
    status: targetStatus,
    requiresAcknowledgement: true,
    createdById: user.id,
    approvedById: targetStatus === "published" ? user.id : null,
  });

  // Se houver data vinculada de compensação, cria também o registro de trabalho compensatório nela
  if ((overrideType === "day_off_compensated" || overrideType === "rest_exchange") && linkedDate) {
    await createScheduleOverride({
      tenantId,
      employeeId,
      overrideDate: linkedDate,
      linkedDate: overrideDate,
      overrideType: "compensatory_work",
      plannedMinutes,
      normalMinutes: validation.normalMinutes,
      remainingMinutes: validation.remainingMinutes,
      remainingTreatment,
      entryTime,
      breakStart,
      breakEnd,
      exitTime,
      reason: `Compensação vinculada à folga de ${overrideDate.split("-").reverse().join("/")}: ${reason}`,
      collectiveAgreement,
      status: targetStatus,
      requiresAcknowledgement: true,
      createdById: user.id,
      approvedById: targetStatus === "published" ? user.id : null,
    });
  }

  if (targetStatus === "published") {
    await recalculateDay({
      tenantId,
      employeeId,
      date: new Date(`${overrideDate}T12:00:00Z`),
    });
    if (linkedDate) {
      await recalculateDay({
        tenantId,
        employeeId,
        date: new Date(`${linkedDate}T12:00:00Z`),
      });
    }
  }

  revalidateAll();
  return {
    success: true,
    message:
      targetStatus === "published"
        ? "Alteração de escala publicada e integrada ao ponto!"
        : "Rascunho salvo com sucesso.",
    warnings: validation.warnings,
  };
}

export async function publishScheduleOverrideAction(id: string): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user || !(await isAdmin())) return { error: "Sem permissão." };

  const item = await getScheduleOverrideById(tenantId, id);
  if (!item) return { error: "Alteração não encontrada." };

  const validation = await validateScheduleOverride({
    tenantId,
    employeeId: item.employeeId,
    overrideDate: String(item.overrideDate).slice(0, 10),
    linkedDate: item.linkedDate ? String(item.linkedDate).slice(0, 10) : null,
    overrideType: item.overrideType as "day_off_compensated" | "day_off_granted" | "compensatory_work" | "rest_exchange",
    plannedMinutes: item.plannedMinutes,
    remainingTreatment: item.remainingTreatment,
    collectiveAgreement: item.collectiveAgreement,
    targetStatus: "published",
  });
  if (!validation.validForPublish && validation.errors.some((e) => !e.includes("Já existe"))) {
    return { error: validation.errors.join(" "), warnings: validation.warnings };
  }

  await updateScheduleOverrideStatus(tenantId, id, "published", user.id);
  await recalculateDay({
    tenantId,
    employeeId: item.employeeId,
    date: new Date(`${item.overrideDate}T12:00:00Z`),
  });

  if (item.linkedDate) {
    const linkedList = await listScheduleOverrides(tenantId, {
      employeeId: item.employeeId,
      startDate: String(item.linkedDate).slice(0, 10),
      endDate: String(item.linkedDate).slice(0, 10),
    });
    for (const linked of linkedList) {
      await updateScheduleOverrideStatus(tenantId, linked.id, "published", user.id);
    }
    await recalculateDay({
      tenantId,
      employeeId: item.employeeId,
      date: new Date(`${item.linkedDate}T12:00:00Z`),
    });
  }

  await logScheduleAudit(
    tenantId,
    user.id,
    "publish_schedule_override",
    "schedule_day_overrides",
    id,
    { status: item.status },
    { status: "published", overrideDate: item.overrideDate, linkedDate: item.linkedDate }
  );

  revalidateAll();
  return { success: true, message: "Alteração publicada." };
}

export async function cancelScheduleOverrideAction(id: string): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user || !(await isAdmin())) return { error: "Sem permissão." };

  const item = await getScheduleOverrideById(tenantId, id);
  if (!item) return { error: "Alteração não encontrada." };

  await updateScheduleOverrideStatus(tenantId, id, "cancelled");
  await recalculateDay({
    tenantId,
    employeeId: item.employeeId,
    date: new Date(`${item.overrideDate}T12:00:00Z`),
  });

  if (item.linkedDate) {
    const linkedList = await listScheduleOverrides(tenantId, {
      employeeId: item.employeeId,
      startDate: String(item.linkedDate).slice(0, 10),
      endDate: String(item.linkedDate).slice(0, 10),
    });
    for (const linked of linkedList) {
      await updateScheduleOverrideStatus(tenantId, linked.id, "cancelled");
    }
    await recalculateDay({
      tenantId,
      employeeId: item.employeeId,
      date: new Date(`${item.linkedDate}T12:00:00Z`),
    });
  }

  await logScheduleAudit(
    tenantId,
    user.id,
    "cancel_schedule_override",
    "schedule_day_overrides",
    id,
    { status: item.status },
    { status: "cancelled" }
  );

  revalidateAll();
  return { success: true, message: "Alteração cancelada." };
}

export async function acknowledgeScheduleOverrideAction(id: string): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user || !(await isAdmin())) return { error: "Sem permissão." };

  const updated = await acknowledgeScheduleOverride(tenantId, id);
  if (!updated) return { error: "Alteração não encontrada." };

  await logScheduleAudit(
    tenantId,
    user.id,
    "acknowledge_schedule_override",
    "schedule_day_overrides",
    id,
    null,
    { acknowledgedAt: updated.acknowledgedAt }
  );

  revalidateAll();
  return { success: true, message: "Ciência / via assinada registrada." };
}
