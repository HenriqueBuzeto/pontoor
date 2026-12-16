import { NextRequest } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { workSchedules, branches, employees } from "@/lib/db/schema";
import { isSaturdayRotation } from "@/lib/services/saturday-rotation";
import { isRenataRollout, resolveSchedulePolicy, resolveBaseDay } from "@/lib/services/schedule-policy";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { isAdmin } from "@/lib/auth/is-admin";
import { getTenantById } from "@/lib/repositories/tenants";
import { getEmployeeById } from "@/lib/repositories/employees";
import {
  listSchedulePolicies,
  listScheduleOverrides,
} from "@/lib/repositories/schedules";
import { listHolidaysByRange } from "@/lib/repositories/holidays";
import { getNationalHolidaySet } from "@/lib/services/holidays";

function escapeHtml(value: unknown) { return String(value ?? "—").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

function fmtDateBR(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function fmtMin(m: number) {
  const h = Math.floor(Math.abs(m) / 60);
  const min = Math.abs(m) % 60;
  return `${h}h${String(min).padStart(2, "0")}`;
}

export async function GET(req: NextRequest) {
  const tenantId = await getCurrentTenantId();
  if (!tenantId) return new Response("Sem tenant.", { status: 401 });
  if (!(await isAdmin())) return new Response("Sem permissão.", { status: 403 });

  const search = req.nextUrl.searchParams;
  const tipo = search.get("tipo") ?? "individual";
  const employeeId = search.get("employeeId") ?? "";
  const year = Number(search.get("year") ?? new Date().getFullYear());
  const month = Number(search.get("month") ?? new Date().getMonth() + 1);
  const formato = (search.get("formato") ?? "csv").toLowerCase();

  const [units, tenant, policies, overrides] = await Promise.all([
    getDb().select({id:branches.id,name:branches.name,cnpj:sql<string | null>`to_jsonb(${branches})->>'cnpj'`}).from(branches).where(eq(branches.tenantId,tenantId)),
    getTenantById(tenantId),
    listSchedulePolicies(tenantId),
    listScheduleOverrides(tenantId, {
      employeeId: tipo === "individual" && employeeId ? employeeId : undefined,
      startDate: tipo === "anual" ? `${year}-01-01` : `${year}-${String(month).padStart(2, "0")}-01`,
      endDate:
        tipo === "anual"
          ? `${year}-12-31`
          : `${year}-${String(month).padStart(2, "0")}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`,
    }),
  ]);

  const unitMap = new Map(units.map(u=>[u.id,u]));
  const unitLabel = (id: string | null | undefined) => unitMap.get(id ?? "")?.name ?? "Não cadastrada";
  const unitCnpj = (id: string | null | undefined) => { const unit = unitMap.get(id ?? ""); return unit ? (unit.cnpj || "Não cadastrado") : (tenant?.document || "Não cadastrado"); };
  if (tipo === "individual" && formato === "html") {
    const employee = employeeId ? await getEmployeeById(tenantId, employeeId) : null;
    if (!employee) return new Response("Colaborador não encontrado.", { status: 404 });

    const daysInMonth = new Date(year, month, 0).getDate();
    const startKey = `${year}-${String(month).padStart(2, "0")}-01`;
    const endKey = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
    const [manualHol, natHol] = await Promise.all([
      listHolidaysByRange(tenantId, startKey, endKey),
      getNationalHolidaySet(year),
    ]);
    const holSet = new Set<string>([
      ...(manualHol ?? []).map((h) => String(h.date).slice(0, 10)),
      ...Array.from(natHol).filter((k) => k >= startKey && k <= endKey),
    ]);
    const ovMap = new Map(overrides.map((o) => [String(o.overrideDate).slice(0, 10), o]));

    const [base] = employee.workScheduleId ? await getDb().select().from(workSchedules)
      .where(and(eq(workSchedules.tenantId, tenantId), eq(workSchedules.id, employee.workScheduleId))).limit(1) : [];
    let totalPlanned = 0;
    const rowsHtml = Array.from({ length: daysInMonth }, (_, idx) => {
      const day = idx + 1;
      const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const pol = resolveSchedulePolicy(policies, key, base, isRenataRollout(tenant));
      const dayPlan = resolveBaseDay(key, pol, base);
      const isWork = dayPlan.isWorkDay;
      const ov = ovMap.get(key);
      const isHol = holSet.has(key);

      let tipoDia = isWork ? "Trabalho Normal" : "Repouso Semanal";
      let previsto = dayPlan.minutes;
      let obs = "";

      if (isHol) {
        tipoDia = "Feriado";
        previsto = 0;
      }
      if (ov && ov.status === "published") {
        if (ov.overrideType === "day_off_compensated" || ov.overrideType === "day_off_granted") {
          tipoDia = isSaturdayRotation(ov.reason) ? "Folga de rodízio" : "Folga Autorizada";
          previsto = 0;
          obs = ov.reason;
        } else {
          tipoDia = isSaturdayRotation(ov.reason) ? "Sábado de rodízio" : "Trabalho Compensatório";
          previsto = ov.plannedMinutes;
          obs = ov.reason;
        }
      }
      if (ov?.status === "published" && isSaturdayRotation(ov.reason)) {
        obs += ` | Data vinculada: ${ov.linkedDate ? fmtDateBR(ov.linkedDate) : "—"} | ${ov.overrideType === "compensatory_work" ? `Horários: ${ov.entryTime?.slice(0,5)}–${ov.exitTime?.slice(0,5)}; almoço ${ov.breakStart?.slice(0,5)}–${ov.breakEnd?.slice(0,5)}` : "Folga integral de 8h24"}`;
      }
      totalPlanned += previsto;
      const esc = (s: string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
      return `<tr><td>${fmtDateBR(key)}</td><td>${tipoDia}</td><td>${fmtMin(previsto)}</td><td>${esc(obs)}</td></tr>`;
    }).join("");

    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"/><title>Escala Mensal Individual</title>
<style>body{font-family:Arial,sans-serif;padding:24px;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}th{background:#f3f4f6}.sigs{display:flex;justify-content:space-between;margin-top:40px;gap:32px}.sig{flex:1;border-top:1px solid #374151;text-align:center;padding-top:6px}</style>
</head><body>
<h2>Escala Mensal Individual — ${String(month).padStart(2, "0")}/${year}</h2>
<p><strong>Empresa:</strong> ${escapeHtml(tenant?.name)} | <strong>Unidade cadastrada:</strong> ${escapeHtml(unitLabel(employee.branchId))} | <strong>${employee.branchId ? "CNPJ da unidade" : "CNPJ da empresa"}:</strong> ${escapeHtml(unitCnpj(employee.branchId))}<br/><strong>Colaborador:</strong> ${escapeHtml(employee.name)} (${escapeHtml(employee.registration)})</p>
<table><thead><tr><th>Data</th><th>Classificação</th><th>Jornada Prevista</th><th>Observação</th></tr></thead><tbody>${rowsHtml}</tbody>
<tfoot><tr><th colspan="2">Total Previsto no Mês</th><th colspan="2">${fmtMin(totalPlanned)}</th></tr></tfoot></table>
<div class="sigs"><div class="sig">Assinatura do Colaborador</div><div class="sig">Responsável pela Empresa</div></div>
<script>window.onload=function(){window.print();}</script></body></html>`;

    return new Response(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // CSV / Excel para coletiva, anual ou compensações
  const allEmps = await getDb().select({id:employees.id,name:employees.name,registration:employees.registration,branchId:employees.branchId}).from(employees).where(eq(employees.tenantId,tenantId));
  const empMap = new Map(allEmps.map((e) => [e.id, e]));

  const header = [
    "Colaborador",
    "Matrícula",
    "Unidade cadastrada",
    "CNPJ (unidade ou empresa sem unidade)",
    "Data",
    "Tipo",
    "Data Vinculada",
    "Entrada", "Início almoço", "Fim almoço", "Saída",
    "Previsto (min)",
    "Restante (min)",
    "Status",
    "Motivo",
  ].join(";");

  const csvRows = overrides.map((o) => {
    const emp = empMap.get(o.employeeId);
    return [
      emp?.name ?? o.employeeId,
      emp?.registration ?? "—",
      unitLabel(emp?.branchId),
      unitCnpj(emp?.branchId),
      fmtDateBR(String(o.overrideDate)),
      isSaturdayRotation(o.reason) ? (o.overrideType === "compensatory_work" ? "Sábado de rodízio" : "Folga de rodízio") : o.overrideType,
      o.linkedDate ? fmtDateBR(String(o.linkedDate)) : "—",
      o.entryTime ?? "", o.breakStart ?? "", o.breakEnd ?? "", o.exitTime ?? "",
      String(o.plannedMinutes),
      String(o.remainingMinutes),
      o.status,
      o.reason,
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(";");
  });

  const csv = [header, ...csvRows].join("\r\n");
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="escala-${tipo}-${year}-${String(month).padStart(2, "0")}.csv"`,
    },
  });
}
