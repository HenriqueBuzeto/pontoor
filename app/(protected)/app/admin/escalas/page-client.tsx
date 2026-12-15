"use client";

import { useActionState, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createSchedulePolicyAction,
  deleteSchedulePolicyAction,
  createScheduleOverrideAction,
  publishScheduleOverrideAction,
  cancelScheduleOverrideAction,
  uploadSignedDocumentAction,
  type EscalaActionState,
} from "./actions";
import {
  CalendarDays,
  Clock,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
} from "lucide-react";

type EmployeeItem = { id: string; name: string; registration: string };
type PolicyItem = {
  id: string;
  name: string;
  pattern: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  dailyMinutes: number;
  weeklyMinutes: number;
  breakMinutes: number;
  entryTime: string;
  breakStart: string;
  breakEnd: string;
  exitTime: string;
  workDays: number[];
  legalBasis: string | null;
  status: string;
};
type OverrideItem = {
  id: string;
  employeeId: string;
  overrideDate: string;
  linkedDate: string | null;
  overrideType: string;
  plannedMinutes: number;
  normalMinutes: number;
  remainingMinutes: number;
  remainingTreatment: string | null;
  entryTime: string | null;
  breakStart: string | null;
  breakEnd: string | null;
  exitTime: string | null;
  reason: string;
  collectiveAgreement: string | null;
  status: string;
};

type DocumentItem = {
  id: string;
  overrideId: string;
  version: number;
  status: string;
  signedFileName: string | null;
  uploadedAt: string | null;
};

function fmtMin(m: number) {
  const h = Math.floor(Math.abs(m) / 60);
  const min = Math.abs(m) % 60;
  return `${h}h${String(min).padStart(2, "0")}`;
}

function fmtDateBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function EscalasAdminClient({
  employees,
  selectedEmployeeId,
  year,
  month,
  policies,
  overrides,
  holidayKeys,
  documents,
}: {
  employees: EmployeeItem[];
  selectedEmployeeId: string;
  year: number;
  month: number;
  policies: PolicyItem[];
  overrides: OverrideItem[];
  holidayKeys: string[];
  documents: DocumentItem[];
}) {
  const [activeTab, setActiveTab] = useState<"calendario" | "vigencias" | "documentos" | "relatorios">("calendario");
  const [empId, setEmpId] = useState(selectedEmployeeId);
  const [overrideType, setOverrideType] = useState<string>("day_off_compensated");

  const [policyState, policyAction] = useActionState<EscalaActionState, FormData>(
    (prev, fd) => createSchedulePolicyAction(prev, fd),
    {}
  );
  const [overrideState, overrideAction] = useActionState<EscalaActionState, FormData>(
    (prev, fd) => createScheduleOverrideAction(prev, fd),
    {}
  );
  const [uploadState, uploadAction] = useActionState<EscalaActionState, FormData>(
    (prev, fd) => uploadSignedDocumentAction(prev, fd),
    {}
  );

  // Preset state for Vigências 5x2
  const [pName, setPName] = useState("Escala 5x2 — 42h (EC 141/2026)");
  const [pFrom, setPFrom] = useState("2026-12-16");
  const [pTo, setPTo] = useState("2027-12-15");
  const [pEntry, setPEntry] = useState("08:00");
  const [pBreakStart, setPBreakStart] = useState("12:00");
  const [pBreakEnd, setPBreakEnd] = useState("13:36");
  const [pExit, setPExit] = useState("18:00");
  const [pBasis, setPBasis] = useState("EC nº 141/2026, Decreto nº 13.173/2026");

  const applyPreset42h = () => {
    setPName("Escala 5x2 — 42h (Etapa 1)");
    setPFrom("2026-12-16");
    setPTo("2027-12-15");
    setPEntry("08:00");
    setPBreakStart("12:00");
    setPBreakEnd("13:36");
    setPExit("18:00");
    setPBasis("EC nº 141/2026, Decreto nº 13.173/2026 (8h24/dia, 42h/semana)");
  };

  const applyPreset40h = () => {
    setPName("Escala 5x2 — 40h (Etapa 2)");
    setPFrom("2027-12-16");
    setPTo("");
    setPEntry("08:00");
    setPBreakStart("12:00");
    setPBreakEnd("14:00");
    setPExit("18:00");
    setPBasis("EC nº 141/2026 — Etapa 2 a partir de 16/12/2027 (8h00/dia, 40h/semana)");
  };

  const holidaySet = new Set(holidayKeys);
  const empOverrides = overrides.filter((o) => o.employeeId === empId);
  const overrideByDate = new Map(empOverrides.map((o) => [o.overrideDate, o]));

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0)).getUTCDay(); // 0=Dom..6=Sab
  const offsetMon = firstWeekday === 0 ? 6 : firstWeekday - 1; // Seg=0..Dom=6

  const findPolicyForDate = (dateKey: string) =>
    policies.find(
      (p) =>
        p.status === "published" &&
        p.effectiveFrom <= dateKey &&
        (!p.effectiveTo || p.effectiveTo >= dateKey)
    ) ?? null;

  const empNameMap = new Map(employees.map((e) => [e.id, e.name]));

  return (
    <div className="space-y-6">
      {/* KPIs reais */}
      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Colaboradores Ativos</p>
            <p className="mt-1 text-2xl font-bold text-ponto-black">{employees.length}</p>
          </CardContent>
        </Card>
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Vigências Publicadas</p>
            <p className="mt-1 text-2xl font-bold text-ponto-black">
              {policies.filter((p) => p.status === "published").length}
            </p>
          </CardContent>
        </Card>
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Alterações Publicadas</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {overrides.filter((o) => o.status === "published").length}
            </p>
          </CardContent>
        </Card>
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Rascunhos Pendentes</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">
              {overrides.filter((o) => o.status === "draft").length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Navegação por abas */}
      <div className="flex flex-wrap gap-2 border-b border-ponto-border pb-2">
        <Button
          type="button"
          variant={activeTab === "calendario" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("calendario")}
        >
          <CalendarDays className="mr-1.5 h-4 w-4" />
          Calendário & Folgas Manuais
        </Button>
        <Button
          type="button"
          variant={activeTab === "vigencias" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("vigencias")}
        >
          <Clock className="mr-1.5 h-4 w-4" />
          Vigências 5x2 (42h / 40h)
        </Button>
        <Button
          type="button"
          variant={activeTab === "documentos" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("documentos")}
        >
          <FileText className="mr-1.5 h-4 w-4" />
          Documentos & Assinaturas ({overrides.length})
        </Button>
        <Button
          type="button"
          variant={activeTab === "relatorios" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("relatorios")}
        >
          <FileText className="mr-1.5 h-4 w-4" />
          Relatórios
        </Button>
      </div>

      {activeTab === "calendario" && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Calendário */}
          <Card className="border-ponto-border lg:col-span-2">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-ponto-border/50 pb-4">
              <CardTitle className="text-base">
                Planejamento Mensal ({String(month).padStart(2, "0")}/{year})
              </CardTitle>
              <form method="get" action="/app/admin/escalas" className="flex flex-wrap items-center gap-2">
                <select
                  name="employeeId"
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  className="h-9 rounded-md border border-ponto-border bg-white px-2 text-xs"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.registration})
                    </option>
                  ))}
                </select>
                <Input name="month" type="number" min={1} max={12} defaultValue={month} className="h-9 w-16 text-xs" />
                <Input name="year" type="number" min={2025} max={2030} defaultValue={year} className="h-9 w-20 text-xs" />
                <Button type="submit" size="sm" variant="secondary">
                  Filtrar
                </Button>
              </form>
            </CardHeader>
            <CardContent className="p-4">
              <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-ponto-muted mb-2">
                <div>Seg</div>
                <div>Ter</div>
                <div>Qua</div>
                <div>Qui</div>
                <div>Sex</div>
                <div>Sáb</div>
                <div>Dom</div>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: offsetMon }).map((_, i) => (
                  <div key={`empty-${i}`} className="h-16 rounded-md bg-slate-50/50" />
                ))}
                {Array.from({ length: daysInMonth }, (_, idx) => {
                  const day = idx + 1;
                  const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
                  const wd = dt.getUTCDay();
                  const ov = overrideByDate.get(key);
                  const isHol = holidaySet.has(key);
                  const pol = findPolicyForDate(key);
                  const isWork = pol ? pol.workDays.includes(wd) : wd >= 1 && wd <= 5;
                  const dailyMin = pol?.dailyMinutes ?? 480;

                  let badge = isWork ? fmtMin(dailyMin) : "Folga";
                  let bg = isWork ? "bg-white border-ponto-border" : "bg-slate-50 border-slate-200 text-ponto-muted";

                  if (isHol) {
                    badge = "Feriado";
                    bg = "bg-sky-50 border-sky-200 text-sky-800";
                  }
                  if (ov) {
                    if (ov.overrideType === "day_off_compensated" || ov.overrideType === "day_off_granted") {
                      badge = ov.status === "draft" ? "Folga (Rasc.)" : "Folga Prog.";
                      bg = "bg-emerald-50 border-emerald-300 text-emerald-800";
                    } else {
                      badge = `Comp. ${fmtMin(ov.plannedMinutes)}`;
                      bg = "bg-amber-50 border-amber-300 text-amber-900";
                    }
                  }

                  return (
                    <div key={key} className={`h-16 rounded-md border p-1.5 text-left flex flex-col justify-between ${bg}`}>
                      <span className="text-[11px] font-semibold">{day}</span>
                      <span className="text-[10px] font-medium truncate">{badge}</span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Formulário Manual de Folga / Compensação */}
          <Card className="border-ponto-border">
            <CardHeader className="border-b border-ponto-border/50 pb-4">
              <CardTitle className="text-base">Nova Alteração Manual</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <form action={overrideAction} className="space-y-3">
                <input type="hidden" name="employeeId" value={empId} />

                {overrideState?.error && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                    {overrideState.error}
                  </div>
                )}
                {overrideState?.warnings && overrideState.warnings.length > 0 && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 space-y-1">
                    {overrideState.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
                {overrideState?.success && (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{overrideState.message}</span>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-ponto-muted">Tipo de alteração</label>
                  <select
                    name="overrideType"
                    value={overrideType}
                    onChange={(e) => setOverrideType(e.target.value)}
                    className="h-9 w-full rounded-md border border-ponto-border bg-white px-2 text-xs"
                  >
                    <option value="day_off_compensated">Folga com compensação (integral ou parcial)</option>
                    <option value="day_off_granted">Folga concedida sem compensação</option>
                    <option value="rest_exchange">Transferência de repouso semanal</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-ponto-muted">Data da folga *</label>
                  <Input name="overrideDate" type="date" required className="h-9 text-xs" />
                </div>

                {(overrideType === "day_off_compensated" || overrideType === "rest_exchange") && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ponto-muted">
                        Data vinculada de compensação *
                      </label>
                      <Input name="linkedDate" type="date" required className="h-9 text-xs" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Entrada *</label>
                        <Input name="entryTime" type="time" defaultValue="09:00" className="h-8 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Saída *</label>
                        <Input name="exitTime" type="time" defaultValue="13:00" className="h-8 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Início intervalo</label>
                        <Input name="breakStart" type="time" className="h-8 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Fim intervalo</label>
                        <Input name="breakEnd" type="time" className="h-8 text-xs" />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-ponto-muted">
                        Tratamento de horas restantes (se parcial)
                      </label>
                      <select
                        name="remainingTreatment"
                        className="h-9 w-full rounded-md border border-ponto-border bg-white px-2 text-xs"
                        defaultValue="paid_dispensation"
                      >
                        <option value="paid_dispensation">Dispensa remunerada pela empresa</option>
                        <option value="future_compensation">Compensação futura (acordo válido)</option>
                        <option value="hour_bank_debit">Utilização de saldo positivo no banco de horas</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-ponto-muted">
                        Fundamento / Instrumento Coletivo
                      </label>
                      <Input
                        name="collectiveAgreement"
                        placeholder="Ex.: Acordo Individual / CCT 2026-2027"
                        className="h-9 text-xs"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-ponto-muted">Motivo *</label>
                  <Input
                    name="reason"
                    placeholder="Ex.: Planejamento de Carnaval 2027"
                    required
                    className="h-9 text-xs"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <Button type="submit" name="targetStatus" value="draft" variant="secondary" size="sm" className="flex-1">
                    Salvar Rascunho
                  </Button>
                  <Button type="submit" name="targetStatus" value="published" size="sm" className="flex-1">
                    Publicar Escala
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "vigencias" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-ponto-border">
            <CardHeader className="border-b border-ponto-border/50 pb-4">
              <CardTitle className="text-base">Nova Vigência de Jornada (5x2)</CardTitle>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={applyPreset42h}>
                  Modelo 42h (16/12/2026–15/12/2027)
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={applyPreset40h}>
                  Modelo 40h (A partir 16/12/2027)
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4">
              <form action={policyAction} className="space-y-3">
                {policyState?.error && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                    {policyState.error}
                  </div>
                )}
                {policyState?.success && (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
                    {policyState.message}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-ponto-muted">Nome do modelo *</label>
                  <Input name="name" value={pName} onChange={(e) => setPName(e.target.value)} required className="h-9 text-xs" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ponto-muted">Vigência início *</label>
                    <Input name="effectiveFrom" type="date" value={pFrom} onChange={(e) => setPFrom(e.target.value)} required className="h-9 text-xs" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ponto-muted">Vigência fim (opcional)</label>
                    <Input name="effectiveTo" type="date" value={pTo} onChange={(e) => setPTo(e.target.value)} className="h-9 text-xs" />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-ponto-muted">Entrada</label>
                    <Input name="entryTime" type="time" value={pEntry} onChange={(e) => setPEntry(e.target.value)} className="h-8 text-xs" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-ponto-muted">Almoço</label>
                    <Input name="breakStart" type="time" value={pBreakStart} onChange={(e) => setPBreakStart(e.target.value)} className="h-8 text-xs" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-ponto-muted">Retorno</label>
                    <Input name="breakEnd" type="time" value={pBreakEnd} onChange={(e) => setPBreakEnd(e.target.value)} className="h-8 text-xs" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-ponto-muted">Saída</label>
                    <Input name="exitTime" type="time" value={pExit} onChange={(e) => setPExit(e.target.value)} className="h-8 text-xs" />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-ponto-muted">Base legal</label>
                  <Input name="legalBasis" value={pBasis} onChange={(e) => setPBasis(e.target.value)} className="h-9 text-xs" />
                </div>

                <Button type="submit" size="sm" className="w-full">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Salvar e Publicar Vigência
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-ponto-border">
            <CardHeader className="border-b border-ponto-border/50 pb-4">
              <CardTitle className="text-base">Vigências Cadastradas</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-ponto-border/50 p-0">
              {policies.length === 0 ? (
                <div className="p-6 text-center text-xs text-ponto-muted">
                  Nenhuma vigência cadastrada ainda. Use os botões acima para criar as etapas de 42h e 40h.
                </div>
              ) : (
                policies.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 p-4 text-xs">
                    <div>
                      <p className="font-semibold text-ponto-black">{p.name}</p>
                      <p className="text-ponto-muted">
                        Vigência: {fmtDateBR(p.effectiveFrom)} até {p.effectiveTo ? fmtDateBR(p.effectiveTo) : "indeterminado"}
                      </p>
                      <p className="text-ponto-muted">
                        Jornada: {fmtMin(p.dailyMinutes)}/dia ({fmtMin(p.weeklyMinutes)}/semana) • Intervalo: {fmtMin(p.breakMinutes)}
                      </p>
                      {p.legalBasis && <p className="text-[11px] text-ponto-muted mt-0.5">{p.legalBasis}</p>}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await deleteSchedulePolicyAction(p.id);
                        window.location.reload();
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "documentos" && (
        <Card className="border-ponto-border">
          <CardHeader className="border-b border-ponto-border/50 pb-4">
            <CardTitle className="text-base">Documentos, Assinaturas e Alterações Programadas</CardTitle>
            {uploadState?.error && (
              <div className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                {uploadState.error}
              </div>
            )}
            {uploadState?.success && (
              <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-800">
                {uploadState.message}
              </div>
            )}
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-ponto-surface/60 border-b border-ponto-border">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-ponto-muted">Colaborador</th>
                  <th className="px-4 py-3 text-left font-medium text-ponto-muted">Data</th>
                  <th className="px-4 py-3 text-left font-medium text-ponto-muted">Tipo</th>
                  <th className="px-4 py-3 text-left font-medium text-ponto-muted">Vinculada</th>
                  <th className="px-4 py-3 text-left font-medium text-ponto-muted">Previsto / Restante</th>
                  <th className="px-4 py-3 text-left font-medium text-ponto-muted">Status</th>
                  <th className="px-4 py-3 text-right font-medium text-ponto-muted">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ponto-border/50">
                {overrides.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-ponto-muted">
                      Nenhuma alteração de escala registrada.
                    </td>
                  </tr>
                ) : (
                  overrides.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-medium text-ponto-black">
                        {empNameMap.get(o.employeeId) ?? o.employeeId}
                      </td>
                      <td className="px-4 py-3">{fmtDateBR(o.overrideDate)}</td>
                      <td className="px-4 py-3">
                        {o.overrideType === "day_off_compensated"
                          ? "Folga c/ compensação"
                          : o.overrideType === "day_off_granted"
                          ? "Folga concedida"
                          : o.overrideType === "compensatory_work"
                          ? "Trabalho compensatório"
                          : "Troca de repouso"}
                      </td>
                      <td className="px-4 py-3">{o.linkedDate ? fmtDateBR(o.linkedDate) : "—"}</td>
                      <td className="px-4 py-3">
                        {fmtMin(o.plannedMinutes)}
                        {o.remainingMinutes > 0 && (
                          <span className="ml-1 text-amber-700">
                            (Restante: {fmtMin(o.remainingMinutes)})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            o.status === "published"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}
                        >
                          {o.status === "published" ? "Publicada" : "Rascunho"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <a
                          href={`/app/admin/escalas/termo?id=${o.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center rounded border border-ponto-border px-2 py-1 text-[11px] font-medium hover:bg-slate-50"
                        >
                          Termo PDF
                        </a>
                        {(() => {
                          const signedDoc = documents.find(
                            (d) => d.overrideId === o.id && d.status === "signed_uploaded"
                          );
                          return signedDoc ? (
                            <a
                              href={`/app/admin/escalas/documentos/${signedDoc.id}/download`}
                              className="inline-flex items-center rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                            >
                              Baixar Assinado (v{signedDoc.version})
                            </a>
                          ) : (
                            <form action={uploadAction} className="inline-flex items-center gap-1">
                              <input type="hidden" name="overrideId" value={o.id} />
                              <input
                                type="file"
                                name="file"
                                accept=".pdf,.png,.jpg,.jpeg"
                                required
                                className="w-36 text-[10px]"
                              />
                              <Button type="submit" size="sm" variant="secondary">
                                Anexar
                              </Button>
                            </form>
                          );
                        })()}
                        {o.status === "draft" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              await publishScheduleOverrideAction(o.id);
                              window.location.reload();
                            }}
                          >
                            Publicar
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            await cancelScheduleOverrideAction(o.id);
                            window.location.reload();
                          }}
                        >
                          Cancelar
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
      {activeTab === "relatorios" && (
        <Card className="border-ponto-border">
          <CardHeader className="border-b border-ponto-border/50 pb-4">
            <CardTitle className="text-base">Relatórios de Escalas, Folgas e Compensações</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
            <a
              href={`/app/admin/escalas/relatorio?tipo=individual&employeeId=${empId}&month=${month}&year=${year}&formato=html`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-ponto-border p-4 hover:bg-slate-50 transition"
            >
              <p className="font-semibold text-sm text-ponto-black">Escala Mensal Individual (PDF/Imprimir)</p>
              <p className="text-xs text-ponto-muted mt-1">
                Todos os dias do mês selecionado com campos para assinatura do colaborador.
              </p>
            </a>
            <a
              href={`/app/admin/escalas/relatorio?tipo=coletiva&month=${month}&year=${year}&formato=csv`}
              className="rounded-lg border border-ponto-border p-4 hover:bg-slate-50 transition"
            >
              <p className="font-semibold text-sm text-ponto-black">Escala Mensal Coletiva (Excel/CSV)</p>
              <p className="text-xs text-ponto-muted mt-1">
                Folgas, compensações e alterações de toda a equipe no mês.
              </p>
            </a>
            <a
              href={`/app/admin/escalas/relatorio?tipo=anual&year=${year}&formato=csv`}
              className="rounded-lg border border-ponto-border p-4 hover:bg-slate-50 transition"
            >
              <p className="font-semibold text-sm text-ponto-black">Planejamento Anual {year} (Excel/CSV)</p>
              <p className="text-xs text-ponto-muted mt-1">
                Visão consolidada das alterações e compensações programadas no ano.
              </p>
            </a>
            <a
              href={`/app/admin/escalas/relatorio?tipo=compensacoes&month=${month}&year=${year}&formato=csv`}
              className="rounded-lg border border-ponto-border p-4 hover:bg-slate-50 transition"
            >
              <p className="font-semibold text-sm text-ponto-black">Relatório de Compensações e Abonos (Excel/CSV)</p>
              <p className="text-xs text-ponto-muted mt-1">
                Minutos previstos, restantes e status das compensações vinculadas.
              </p>
            </a>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
