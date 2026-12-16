import { NextRequest } from "next/server";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { isAdmin } from "@/lib/auth/is-admin";
import { getTenantById } from "@/lib/repositories/tenants";
import { getEmployeeUnit } from "@/lib/services/employee-unit";
import { getEmployeeById } from "@/lib/repositories/employees";
import { isSaturdayRotation } from "@/lib/services/saturday-rotation";
import { getScheduleOverrideById } from "@/lib/repositories/schedules";

function fmtDateBR(iso?: string | null) {
  if (!iso) return "—";
  const [y, m, d] = String(iso).slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function fmtMin(m: number) {
  const h = Math.floor(Math.abs(m) / 60);
  const min = Math.abs(m) % 60;
  return `${h}h${String(min).padStart(2, "0")}`;
}

const TREATMENT_LABEL: Record<string, string> = {
  paid_dispensation: "Dispensa remunerada concedida pela empresa",
  future_compensation: "Compensação futura mediante regime válido",
  hour_bank_debit: "Utilização de saldo positivo do banco de horas",
};

export async function GET(req: NextRequest) {
  const tenantId = await getCurrentTenantId();
  if (!tenantId) return new Response("Sem tenant.", { status: 401 });
  if (!(await isAdmin())) return new Response("Sem permissão.", { status: 403 });

  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!id) return new Response("ID inválido.", { status: 400 });

  const [tenant, override] = await Promise.all([
    getTenantById(tenantId),
    getScheduleOverrideById(tenantId, id),
  ]);

  if (!override) return new Response("Alteração não encontrada.", { status: 404 });
  const [employee, unit] = await Promise.all([getEmployeeById(tenantId, override.employeeId),getEmployeeUnit(tenantId,override.employeeId)]);

  const rotation = isSaturdayRotation(override.reason);
  const offDate = override.overrideType === "compensatory_work" ? override.linkedDate : override.overrideDate;
  const workDate = override.overrideType === "compensatory_work" ? override.overrideDate : override.linkedDate;
  const esc = (value: unknown) => String(value ?? "—").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\x27/g,"&#39;");
  const time = (value: string | null) => value ? value.slice(0,5) : "—";
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Termo de Alteração de Escala</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111827; margin: 0; padding: 32px; font-size: 13px; line-height: 1.5; }
    .box { max-width: 780px; margin: 0 auto; border: 1px solid #d1d5db; padding: 28px; border-radius: 6px; }
    h1 { font-size: 16px; text-align: center; text-transform: uppercase; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #d1d5db; padding: 8px 10px; text-align: left; }
    th { background: #f3f4f6; width: 38%; }
    .sigs { display: flex; justify-content: space-between; margin-top: 48px; gap: 32px; }
    .sig { flex: 1; text-align: center; border-top: 1px solid #374151; padding-top: 6px; font-size: 12px; }
    .meta { margin-top: 24px; font-size: 10px; color: #6b7280; text-align: center; }
    @media print { body { padding: 0; } .box { border: none; } }
  </style>
</head>
<body>
  <div class="box">
    <h1>${rotation ? "Termo Individual de Rodízio de Sábados e Folga Semanal" : "Termo de Alteração de Escala e Ciência do Colaborador"}</h1>
    <p><strong>Empresa:</strong> ${esc(tenant?.name)}</p>
    <p><strong>Unidade cadastrada:</strong> ${esc(unit?.name ?? "Não cadastrada")} &nbsp;|&nbsp; <strong>${unit ? "CNPJ da unidade" : "CNPJ da empresa"}:</strong> ${esc(unit ? (unit.cnpj || "Não cadastrado") : (tenant?.document || "Não cadastrado"))}</p>
    <p><strong>Colaborador:</strong> ${esc(employee?.name)} &nbsp;|&nbsp; <strong>Matrícula:</strong> ${esc(employee?.registration)}</p>

    <p>A empresa comunica previamente a alteração excepcional da escala de trabalho do colaborador, conforme as datas e condições abaixo, observados os requisitos legais e o instrumento coletivo ou acordo aplicável.</p>

    ${rotation ? `<p>Programação individual de rodízio 5x2: o trabalho de sábado substitui uma jornada de segunda a sexta da mesma semana, mantendo o domingo como repouso e sem diferença de horas prevista.</p>` : ""}
    <table>
      ${rotation ? `<tr><th>Sábado de trabalho</th><td>${fmtDateBR(workDate)}</td></tr><tr><th>Folga integral vinculada</th><td>${fmtDateBR(offDate)}</td></tr><tr><th>Entrada / saída</th><td>${time(override.entryTime)} às ${time(override.exitTime)}</td></tr><tr><th>Intervalo de almoço</th><td>${time(override.breakStart)} às ${time(override.breakEnd)} — 1h36</td></tr><tr><th>Jornada efetiva prevista no sábado</th><td>8h24 (504 minutos)</td></tr><tr><th>Jornada dispensada no dia de folga</th><td>8h24 — folga integral remunerada</td></tr><tr><th>Diferença de jornada prevista</th><td>0h00 — sem débito ou abono adicional previsto</td></tr><tr><th>Repouso de domingo</th><td>Mantido</td></tr>` : `<tr><th>Data principal (${override.overrideType === "compensatory_work" ? "Trabalho compensatório" : "Folga"})</th><td>${fmtDateBR(override.overrideDate)}</td></tr>
      <tr><th>Data vinculada</th><td>${fmtDateBR(override.linkedDate)}</td></tr>
      <tr><th>Horários programados</th><td>${override.entryTime ? `${String(override.entryTime).slice(0, 5)} às ${String(override.exitTime ?? "").slice(0, 5)}` : "Folga integral"}</td></tr>
      <tr><th>Jornada prevista</th><td>${fmtMin(override.plannedMinutes)} (Habitual: ${fmtMin(override.normalMinutes)})</td></tr>
      ${override.remainingMinutes > 0 ? `<tr><th>Diferença (Compensação parcial)</th><td>${fmtMin(override.remainingMinutes)} — ${TREATMENT_LABEL[override.remainingTreatment ?? ""] ?? "A definir"}</td></tr>` : ""}
      `}
      <tr><th>Motivo</th><td>${esc(override.reason)}</td></tr>
      <tr><th>Fundamento / Instrumento Coletivo</th><td>${esc(override.collectiveAgreement ?? "Não informado; observar o regime aplicável")}</td></tr>
      <tr><th>Situação</th><td>${override.status === "published" ? "Publicada" : override.status === "cancelled" ? "Cancelada / substituída — histórico" : "Rascunho — não publicado"}</td></tr>
    </table>

    <p>Declaro ter recebido ciência da programação acima. Este documento não implica renúncia a direitos trabalhistas nem substitui instrumento coletivo ou acordo exigido pela legislação.</p>

    <div class="sigs">
      <div class="sig">Assinatura do Colaborador<br/>${esc(employee?.name)}</div>
      <div class="sig">Responsável pela Empresa<br/>${esc(tenant?.name)}</div>
    </div>

    <div class="meta">
      Identificador: ${override.id} • Emissão: ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })} (horário de Brasília)
    </div>
  </div>
  <script>window.onload = function() { window.print(); }</script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
