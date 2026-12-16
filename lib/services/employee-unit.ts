import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { branches, employees } from "@/lib/db/schema";

export async function getEmployeeUnit(tenantId: string, employeeId: string) {
  const [row] = await getDb().select({
    id: branches.id, name: branches.name, city: branches.city, state: branches.state,
    // Compatible with databases awaiting migration 0006.
    cnpj: sql<string | null>`to_jsonb(${branches})->>'cnpj'`,
  }).from(employees).innerJoin(branches, and(eq(branches.id, employees.branchId), eq(branches.tenantId, tenantId)))
    .where(and(eq(employees.tenantId, tenantId), eq(employees.id, employeeId))).limit(1);
  return row ?? null;
}
