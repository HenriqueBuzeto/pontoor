import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { employees, workSchedules } from "@/lib/db/schema";
import { getTenantById } from "@/lib/repositories/tenants";
import { listSchedulePolicies, listScheduleOverrides } from "@/lib/repositories/schedules";
import { listVacationsByRange } from "@/lib/repositories/vacations";
import { isRenataRollout, resolveBaseDay, resolveSchedulePolicy } from "@/lib/services/schedule-policy";

// Shared read model for reports when no daily calculation exists yet.
export async function loadExpectedSchedule(tenantId: string, startDate: string, endDate: string, employeeId?: string) {
  const db = getDb();
  const [tenant, staff, bases, policies, overrides, vacations] = await Promise.all([
    getTenantById(tenantId),
    db.select({id: employees.id, workScheduleId: employees.workScheduleId}).from(employees).where(employeeId ? and(eq(employees.tenantId,tenantId),eq(employees.id,employeeId)) : eq(employees.tenantId,tenantId)),
    db.select().from(workSchedules).where(eq(workSchedules.tenantId,tenantId)),
    listSchedulePolicies(tenantId),
    listScheduleOverrides(tenantId,{employeeId,startDate,endDate}),
    listVacationsByRange(tenantId,startDate,endDate),
  ]);
  const staffMap=new Map(staff.map(e=>[e.id,e.workScheduleId]));
  const baseMap=new Map(bases.map(b=>[b.id,b]));
  const published=new Map(overrides.filter(o=>o.status==="published").map(o=>[o.employeeId+":"+o.overrideDate,o]));
  return (id:string,key:string,legacyMinutes:number) => {
    const ov=published.get(id+":"+key);
    if(vacations.some(v=>v.employeeId===id&&v.startDate<=key&&v.endDate>=key))return 0;
    if(ov?.overrideType==="day_off_compensated"||ov?.overrideType==="day_off_granted")return 0;
    if(ov?.overrideType==="compensatory_work")return ov.plannedMinutes;
    const base=baseMap.get(staffMap.get(id)??"");
    const policy=resolveSchedulePolicy(policies,key,base,isRenataRollout(tenant));
    return policy?resolveBaseDay(key,policy,base).minutes:legacyMinutes;
  };
}
