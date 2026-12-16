import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { scheduleDocuments, workSchedules, employees as employeeTable, branches } from "@/lib/db/schema";
import { getTenantById } from "@/lib/repositories/tenants";
import { isRenataRollout } from "@/lib/services/schedule-policy";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { isAdmin } from "@/lib/auth/is-admin";
import { listSchedulePolicies, listScheduleOverrides } from "@/lib/repositories/schedules";
import { listHolidaysByRange } from "@/lib/repositories/holidays";
import { getNationalHolidaySet } from "@/lib/services/holidays";
import { Card, CardContent } from "@/components/ui/card";
import { EscalasAdminClient } from "./page-client";
import { RenataUnitSetup } from "./unit-setup";

type Props = {
  searchParams: Promise<{ employeeId?: string; month?: string; year?: string }>;
};

export default async function AdminEscalasPage({ searchParams }: Props) {
  const tenantId = await getCurrentTenantId();
  if (!tenantId) {
    return (
      <Card className="border-ponto-border">
        <CardContent className="p-8 text-center text-ponto-muted">Sem tenant.</CardContent>
      </Card>
    );
  }

  const ok = await isAdmin();
  if (!ok) {
    return (
      <Card className="border-ponto-border">
        <CardContent className="p-8 text-center text-ponto-muted">
          Sem permissão. Apenas administradores podem gerenciar escalas, folgas e compensações.
        </CardContent>
      </Card>
    );
  }

  const [params, tenant] = await Promise.all([searchParams, getTenantById(tenantId)]);
  const renataRollout = isRenataRollout(tenant);
  const now = new Date();
  const openJanuary = renataRollout && now.getFullYear() < 2027 && !params.year && !params.month;
  const requestedYear = Number(params.year ?? (openJanuary ? 2027 : now.getFullYear()));
  const requestedMonth = Number(params.month ?? (openJanuary ? 1 : now.getMonth() + 1));
  const year = Number.isInteger(requestedYear) && requestedYear >= 2020 && requestedYear <= 2100 ? requestedYear : now.getFullYear();
  const month = Number.isInteger(requestedMonth) && requestedMonth >= 1 && requestedMonth <= 12 ? requestedMonth : 1;

  const startKey = `${year}-${String(month).padStart(2, "0")}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const endKey = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  const db = getDb();
  const [employees, policies, overrides, manualHolidays, nationalHolidays, docs, baseSchedules, units] =
    await Promise.all([
      db.select().from(employeeTable).where(and(eq(employeeTable.tenantId, tenantId), eq(employeeTable.status, "active"), isNull(employeeTable.deletedAt))).orderBy(employeeTable.name),
      listSchedulePolicies(tenantId),
      listScheduleOverrides(tenantId, { includeCancelled: true }),
      listHolidaysByRange(tenantId, startKey, endKey),
      getNationalHolidaySet(year),
      db
        .select({
          id: scheduleDocuments.id,
          overrideId: scheduleDocuments.overrideId,
          version: scheduleDocuments.version,
          status: scheduleDocuments.status,
          signedFileName: scheduleDocuments.signedFileName,
          uploadedAt: scheduleDocuments.uploadedAt,
        })
        .from(scheduleDocuments)
        .where(eq(scheduleDocuments.tenantId, tenantId))
        .orderBy(desc(scheduleDocuments.version)),
      db.select().from(workSchedules).where(eq(workSchedules.tenantId, tenantId)),
      db.select({id: branches.id, name: branches.name, city: branches.city}).from(branches).where(eq(branches.tenantId, tenantId)),
    ]);

  const selectedEmployeeId = employees.some(e => e.id === params.employeeId) ? params.employeeId! : employees[0]?.id || "";

  const holidayKeys = new Set<string>();
  for (const h of manualHolidays ?? []) {
    holidayKeys.add(String(h.date).slice(0, 10));
  }
  for (const k of nationalHolidays) {
    if (k >= startKey && k <= endKey) holidayKeys.add(k);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ponto-black">
          Gestão de Escalas
        </h1>
        <p className="text-ponto-muted">
          Planeje jornadas, programe folgas e acompanhe as compensações da equipe em um só lugar.
        </p>
      </div>

      {renataRollout && employees.length > 1 && (!units.some(u=>u.city?.toLowerCase()==="colina") || !units.some(u=>u.city?.toLowerCase()==="jaborandi") || employees.some(e=>!e.branchId)) && <RenataUnitSetup staff={employees.map(e=>({id:e.id,name:e.name,registration:e.registration,branchId:e.branchId}))} units={units}/>}
      <EscalasAdminClient
        employees={employees.map((e) => ({
          id: e.id,
          name: e.name,
          registration: e.registration,
          workScheduleId: e.workScheduleId,
          branchId: e.branchId,
        }))}
        baseSchedules={baseSchedules.map(s => ({ id: s.id, type: s.type, dailyHours: s.dailyHours, weeklyHours: s.weeklyHours, workDays: s.workDays, entryTime: s.entryTime, exitTime: s.exitTime, breakStart: s.breakStart, breakEnd: s.breakEnd, breakMinutes: s.breakMinutes }))}
        units={units}
        renataRollout={renataRollout}
        selectedEmployeeId={selectedEmployeeId}
        year={year}
        month={month}
        policies={policies.map((p) => ({
          id: p.id,
          workScheduleId: p.workScheduleId,
          name: p.name,
          pattern: p.pattern,
          effectiveFrom: String(p.effectiveFrom).slice(0, 10),
          effectiveTo: p.effectiveTo ? String(p.effectiveTo).slice(0, 10) : null,
          dailyMinutes: p.dailyMinutes,
          weeklyMinutes: p.weeklyMinutes,
          breakMinutes: p.breakMinutes,
          entryTime: String(p.entryTime).slice(0, 5),
          breakStart: p.breakStart ? String(p.breakStart).slice(0, 5) : "",
          breakEnd: p.breakEnd ? String(p.breakEnd).slice(0, 5) : "",
          exitTime: String(p.exitTime).slice(0, 5),
          workDays: Array.isArray(p.workDays) ? p.workDays : [1, 2, 3, 4, 5],
          legalBasis: p.legalBasis,
          status: p.status,
        }))}
        overrides={overrides.map((o) => ({
          id: o.id,
          employeeId: o.employeeId,
          overrideDate: String(o.overrideDate).slice(0, 10),
          linkedDate: o.linkedDate ? String(o.linkedDate).slice(0, 10) : null,
          overrideType: o.overrideType,
          plannedMinutes: o.plannedMinutes,
          normalMinutes: o.normalMinutes,
          remainingMinutes: o.remainingMinutes,
          remainingTreatment: o.remainingTreatment,
          entryTime: o.entryTime ? String(o.entryTime).slice(0, 5) : null,
          breakStart: o.breakStart ? String(o.breakStart).slice(0, 5) : null,
          breakEnd: o.breakEnd ? String(o.breakEnd).slice(0, 5) : null,
          exitTime: o.exitTime ? String(o.exitTime).slice(0, 5) : null,
          reason: o.reason,
          collectiveAgreement: o.collectiveAgreement,
          status: o.status,
        }))}
        holidayKeys={Array.from(holidayKeys)}
        documents={docs.map((d) => ({
          id: d.id,
          overrideId: d.overrideId,
          version: d.version,
          status: d.status,
          signedFileName: d.signedFileName,
          uploadedAt: d.uploadedAt ? d.uploadedAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
