"use server";

import { and, eq, gte, lte, isNull, isNotNull, ne, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { employees, workSchedules, schedulePolicies, scheduleDayOverrides, periodClosures, vacations, holidays, auditLogs, timeCalculations } from "@/lib/db/schema";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { getCurrentUser } from "@/lib/auth/server";
import { isAdmin } from "@/lib/auth/is-admin";
import { getTenantById } from "@/lib/repositories/tenants";
import { getNationalHolidaySet } from "@/lib/services/holidays";
import { isRenataRollout, resolveSchedulePolicy, resolveBaseDay } from "@/lib/services/schedule-policy";
import { parseTimeToMinutes } from "@/lib/services/schedule-engine";
import { ROTATION_PREFIX, isSaturdayRotation, validRotationDates, shiftDate, rotationToday } from "@/lib/services/saturday-rotation";
import type { EscalaActionState } from "./actions";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class RotationError extends Error {}

export async function saveSaturdayRotationAction(_prev: EscalaActionState, form: FormData): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user || !(await isAdmin())) return { error: "Sem permissão." };
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const operation = field("operation");
  if (!["draft", "published", "cancel"].includes(operation)) return { error: "Operação inválida." };
  const oldId = field("rotationId");
  const employeeId = field("employeeId");
  const saturday = field("saturday");
  const dayOff = field("dayOff");
  const entry = field("entryTime"), exit = field("exitTime"), bs = field("breakStart"), be = field("breakEnd");
  const reason = field("reason") || "Rodízio de atendimento da unidade";
  const basis = field("collectiveAgreement") || null;
  const today = rotationToday();
  if (oldId && !uuid.test(oldId)) return { error: "Identificador inválido." };
  if (operation === "cancel" && !oldId) return { error: "Selecione um rodízio." };
  if (operation !== "cancel") {
    if (!uuid.test(employeeId) || !validRotationDates(saturday, dayOff)) return { error: "Escolha um sábado e uma folga de segunda a sexta da mesma semana." };
    if (dayOff <= today || saturday <= today) return { error: "O rodízio deve ser planejado antes das duas datas." };
    const [e,b,r,s] = [entry,bs,be,exit].map(parseTimeToMinutes);
    if ([e,b,r,s].some(v => v === null) || ![entry,bs,be,exit].every(v => /^\d{2}:\d{2}$/.test(v)) ||
      !(e! < b! && b! < r! && r! < s!) || r! - b! !== 96 || s! - e! - 96 !== 504)
      return { error: "O sábado deve ter 8h24 de trabalho e 1h36 de almoço, com horários em ordem." };
  }
  try {
    const tenant = await getTenantById(tenantId);
    const national = operation === "cancel" ? new Set<string>() : await getNationalHolidaySet(Number(saturday.slice(0,4)));
    const offNational = operation === "cancel" || dayOff.slice(0,4) === saturday.slice(0,4) ? national : await getNationalHolidaySet(Number(dayOff.slice(0,4)));
    await getDb().transaction(async tx => {
      // Serialize changes to rotations in the current tenant.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId + ":saturday-rotation"}))`);
      const active = await tx.select().from(scheduleDayOverrides).where(and(eq(scheduleDayOverrides.tenantId, tenantId), ne(scheduleDayOverrides.status, "cancelled")));
      const old = oldId ? active.find(o => o.id === oldId && o.overrideType === "day_off_compensated" && isSaturdayRotation(o.reason)) : undefined;
      if (oldId && !old) throw new RotationError("Rodízio não encontrado ou já alterado. Atualize a página.");
      const counterpart = old ? active.find(o => o.employeeId === old.employeeId && o.overrideType === "compensatory_work" && o.overrideDate === old.linkedDate && o.linkedDate === old.overrideDate && isSaturdayRotation(o.reason)) : undefined;
      if (old && !counterpart) throw new RotationError("Vínculo do rodízio inconsistente. Nenhuma alteração efetuada.");
      if (old && (old.overrideDate <= today || !old.linkedDate || old.linkedDate <= today)) throw new RotationError("Não é possível alterar ou cancelar um rodízio cuja data já chegou.");
      const oldIds = old && counterpart ? [old.id, counterpart.id] : [];
      const affected = [...(old && counterpart ? [{ employeeId: old.employeeId, date: old.overrideDate }, { employeeId: old.employeeId, date: counterpart.overrideDate }] : []),
        ...(operation === "cancel" ? [] : [{ employeeId, date: dayOff }, { employeeId, date: saturday }])];
      for (const { date } of affected) {
        const [closed] = await tx.select({id: periodClosures.id}).from(periodClosures).where(and(eq(periodClosures.tenantId, tenantId), lte(periodClosures.periodStart, date), gte(periodClosures.periodEnd, date), isNotNull(periodClosures.closedAt), isNull(periodClosures.reopenedAt))).limit(1);
        if (closed) throw new RotationError("Competência encerrada: " + date);
      }
      const staff = await tx.select().from(employees).where(eq(employees.tenantId, tenantId));
      const policies = await tx.select().from(schedulePolicies).where(eq(schedulePolicies.tenantId, tenantId));
      const bases = await tx.select().from(workSchedules).where(eq(workSchedules.tenantId, tenantId));
      const dayFor = (id: string, date: string) => {
        const emp = staff.find(e => e.id === id);
        const base = bases.find(b => b.id === emp?.workScheduleId);
        return resolveBaseDay(date, resolveSchedulePolicy(policies, date, base, isRenataRollout(tenant)), base);
      };
      if (operation !== "cancel") {
        const emp = staff.find(e => e.id === employeeId && e.status === "active" && !e.deletedAt);
        if (!emp) throw new RotationError("Colaboradora ativa não encontrada nesta empresa.");
        const weekStart = shiftDate(saturday, -5);
        const weekEnd = shiftDate(saturday, 1);
        const regular = Array.from({length: 7}, (_, i) => dayFor(employeeId, shiftDate(weekStart,i)));
        if (!regular.slice(0,5).every(d => d.isWorkDay && d.minutes === 504) || regular[5].isWorkDay || regular[6].isWorkDay)
          throw new RotationError("Este rodízio exige jornada padrão de 42h (8h24 de segunda a sexta, sábado e domingo de repouso).");
        const others = active.filter(o => !oldIds.includes(o.id));
        if (others.some(o => o.employeeId === employeeId && o.overrideDate >= weekStart && o.overrideDate <= weekEnd)) throw new RotationError("Já existe outra alteração para esta colaboradora na semana. Resolva o conflito antes de programar.");
        if (others.some(o => o.overrideDate === saturday && o.overrideType === "compensatory_work" && isSaturdayRotation(o.reason) && staff.find(e=>e.id===o.employeeId)?.branchId === emp.branchId))
          throw new RotationError("Este sábado já tem uma colaboradora no rodízio desta unidade.");
        for (const date of [dayOff, saturday]) {
          const [vacation] = await tx.select({id: vacations.id}).from(vacations).where(and(eq(vacations.tenantId,tenantId),eq(vacations.employeeId,employeeId),lte(vacations.startDate,date),gte(vacations.endDate,date))).limit(1);
          if (vacation) throw new RotationError("Conflito com férias em " + date);
          const [holiday] = await tx.select({date: holidays.date}).from(holidays).where(and(eq(holidays.tenantId,tenantId),eq(holidays.date,date))).limit(1);
          if (holiday || (date === saturday ? national : offNational).has(date)) throw new RotationError("A data é um feriado cadastrado. Utilize o fluxo específico de feriados.");
        }
      }
      if (oldIds.length) await tx.update(scheduleDayOverrides).set({status:"cancelled",updatedAt:new Date()}).where(and(eq(scheduleDayOverrides.tenantId,tenantId),inArray(scheduleDayOverrides.id,oldIds)));
      let newId: string | null = null;
      if (operation !== "cancel") {
        const status = operation === "published" ? "published" : "draft";
        const common = {tenantId,employeeId,normalMinutes:504,remainingMinutes:0,remainingTreatment:null,entryTime:entry,exitTime:exit,breakStart:bs,breakEnd:be,reason:ROTATION_PREFIX + reason,collectiveAgreement:basis,status,requiresAcknowledgement:true,createdById:user.id,approvedById:status==="published"?user.id:null};
        const rows = await tx.insert(scheduleDayOverrides).values([
          {...common, overrideDate:dayOff, linkedDate:saturday, overrideType:"day_off_compensated", plannedMinutes:0},
          {...common, overrideDate:saturday, linkedDate:dayOff, overrideType:"compensatory_work", plannedMinutes:504},
        ]).returning({id:scheduleDayOverrides.id,overrideDate:scheduleDayOverrides.overrideDate});
        newId = rows.find(r=>r.overrideDate===dayOff)?.id ?? null;
        if (!newId) throw new RotationError("Não foi possível criar o vínculo.");
      }
      // These dates are strictly future. Refresh existing projections without inventing punches/absences.
      for (const item of affected) {
        const [calc] = await tx.select().from(timeCalculations).where(and(eq(timeCalculations.tenantId,tenantId),eq(timeCalculations.employeeId,item.employeeId),eq(timeCalculations.date,item.date))).limit(1);
        if (!calc) continue;
        if ((calc.workedMinutes ?? 0) > 0) throw new RotationError("Já existem horas apuradas em uma das datas. Use o fluxo de tratamento de ponto.");
        let expected = dayFor(item.employeeId,item.date).minutes;
        if (operation === "published" && item.employeeId === employeeId) {
          if (item.date === dayOff) expected = 0;
          else if (item.date === saturday) expected = 504;
        }
        await tx.update(timeCalculations).set({expectedMinutes:expected,balanceMinutes:0,overtimeMinutes:0,absent:false}).where(eq(timeCalculations.id,calc.id));
      }
      await tx.insert(auditLogs).values({tenantId,userId:user.id,action:operation==="cancel"?"cancel_saturday_rotation":old?"replace_saturday_rotation":"create_saturday_rotation",entity:"schedule_day_overrides",entityId:newId??oldId,before:old&&counterpart?{folga:old,trabalho:counterpart}:null,after:{operation,newId,employeeId:operation==="cancel"?old?.employeeId:employeeId,saturday:operation==="cancel"?old?.linkedDate:saturday,dayOff:operation==="cancel"?old?.overrideDate:dayOff,entry,exit,breakStart:bs,breakEnd:be,reason}});
    });
    for (const path of ["/app/admin/escalas","/app/espelho","/app/banco-horas","/app/admin/banco-horas","/app"]) revalidatePath(path);
    return {success:true,message:operation==="cancel"?"Rodízio cancelado. Histórico preservado.":operation==="published"?"Rodízio publicado: 8h24 no sábado e folga integral vinculada.":"Rodízio salvo como rascunho."};
  } catch (error) {
    if (!(error instanceof RotationError)) console.error("[saturday-rotation]",error);
    return {error:error instanceof RotationError?error.message:"Não foi possível salvar o rodízio. Nenhuma alteração parcial foi confirmada."};
  }
}
