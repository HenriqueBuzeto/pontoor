import { and, asc, desc, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getTenantById } from "@/lib/repositories/tenants";
import { isRenataRollout, resolveSchedulePolicy } from "@/lib/services/schedule-policy";
import {
  schedulePolicies,
  workSchedules,
  scheduleDayOverrides,
  type NewSchedulePolicy,
  type NewScheduleDayOverride,
} from "@/lib/db/schema";

export async function listSchedulePolicies(tenantId: string) {
  const db = getDb();
  return db
    .select()
    .from(schedulePolicies)
    .where(eq(schedulePolicies.tenantId, tenantId))
    .orderBy(asc(schedulePolicies.effectiveFrom));
}

export async function createSchedulePolicy(data: NewSchedulePolicy) {
  const db = getDb();
  const [row] = await db.insert(schedulePolicies).values(data).returning();
  return row;
}

export async function updateSchedulePolicyStatus(
  tenantId: string,
  id: string,
  status: "draft" | "published" | "archived"
) {
  const db = getDb();
  const [row] = await db
    .update(schedulePolicies)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(schedulePolicies.tenantId, tenantId), eq(schedulePolicies.id, id)))
    .returning();
  return row ?? null;
}

export async function deleteSchedulePolicy(tenantId: string, id: string) {
  const db = getDb();
  const [row] = await db
    .delete(schedulePolicies)
    .where(and(eq(schedulePolicies.tenantId, tenantId), eq(schedulePolicies.id, id)))
    .returning();
  return row ?? null;
}

export async function getEffectiveSchedulePolicyForDate(
  tenantId: string,
  dateKey: string,
  workScheduleId?: string | null
) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schedulePolicies)
    .where(
      and(
        eq(schedulePolicies.tenantId, tenantId),
        eq(schedulePolicies.status, "published"),
        lte(schedulePolicies.effectiveFrom, dateKey),
        or(isNull(schedulePolicies.effectiveTo), gte(schedulePolicies.effectiveTo, dateKey))
      )
    )
    .orderBy(desc(schedulePolicies.effectiveFrom));

  const [tenant, baseRows] = await Promise.all([
    getTenantById(tenantId),
    workScheduleId
      ? db.select().from(workSchedules).where(and(eq(workSchedules.tenantId, tenantId), eq(workSchedules.id, workScheduleId))).limit(1)
      : Promise.resolve([]),
  ]);
  return resolveSchedulePolicy(rows, dateKey, baseRows[0] ?? null, isRenataRollout(tenant));
}

export async function listScheduleOverrides(
  tenantId: string,
  opts?: { employeeId?: string; startDate?: string; endDate?: string; includeCancelled?: boolean }
) {
  const db = getDb();
  const conditions = [
    eq(scheduleDayOverrides.tenantId, tenantId),
    ...(opts?.includeCancelled ? [] : [ne(scheduleDayOverrides.status, "cancelled")]),
  ];
  if (opts?.employeeId) {
    conditions.push(eq(scheduleDayOverrides.employeeId, opts.employeeId));
  }
  if (opts?.startDate) {
    conditions.push(gte(scheduleDayOverrides.overrideDate, opts.startDate));
  }
  if (opts?.endDate) {
    conditions.push(lte(scheduleDayOverrides.overrideDate, opts.endDate));
  }

  return db
    .select()
    .from(scheduleDayOverrides)
    .where(and(...conditions))
    .orderBy(asc(scheduleDayOverrides.overrideDate));
}

export async function getScheduleOverrideById(tenantId: string, id: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(scheduleDayOverrides)
    .where(and(eq(scheduleDayOverrides.tenantId, tenantId), eq(scheduleDayOverrides.id, id)))
    .limit(1);
  return row ?? null;
}

export async function getPublishedOverrideForDate(
  tenantId: string,
  employeeId: string,
  dateKey: string
) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(scheduleDayOverrides)
    .where(
      and(
        eq(scheduleDayOverrides.tenantId, tenantId),
        eq(scheduleDayOverrides.employeeId, employeeId),
        eq(scheduleDayOverrides.overrideDate, dateKey),
        eq(scheduleDayOverrides.status, "published")
      )
    )
    .limit(1);
  return row ?? null;
}

export async function createScheduleOverride(data: NewScheduleDayOverride) {
  const db = getDb();
  const [row] = await db.insert(scheduleDayOverrides).values(data).returning();
  return row;
}

export async function updateScheduleOverrideStatus(
  tenantId: string,
  id: string,
  status: "draft" | "approved" | "published" | "cancelled",
  approvedById?: string | null
) {
  const db = getDb();
  const [row] = await db
    .update(scheduleDayOverrides)
    .set({
      status,
      approvedById: approvedById ?? undefined,
      updatedAt: new Date(),
    })
    .where(and(eq(scheduleDayOverrides.tenantId, tenantId), eq(scheduleDayOverrides.id, id)))
    .returning();
  return row ?? null;
}

export async function acknowledgeScheduleOverride(tenantId: string, id: string) {
  const db = getDb();
  const [row] = await db
    .update(scheduleDayOverrides)
    .set({ acknowledgedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(scheduleDayOverrides.tenantId, tenantId), eq(scheduleDayOverrides.id, id)))
    .returning();
  return row ?? null;
}
