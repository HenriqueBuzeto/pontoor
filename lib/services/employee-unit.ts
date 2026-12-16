import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { branches, employees } from "@/lib/db/schema";

export async function getEmployeeUnit(tenantId: string, employeeId: string) {
  const [row] = await getDb().select({
    id: branches.id, name: branches.name, city: branches.city, state: branches.state,
  }).from(employees).innerJoin(branches, and(eq(branches.id, employees.branchId), eq(branches.tenantId, tenantId)))
    .where(and(eq(employees.tenantId, tenantId), eq(employees.id, employeeId))).limit(1);
  return row ?? null;
}
