"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { SaturdayRotationPanel } from "./rotation-panel";
import { isSaturdayRotation } from "@/lib/services/saturday-rotation";
import { resolveSchedulePolicy, resolveBaseDay, type BaseSchedule } from "@/lib/services/schedule-policy";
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
  ChevronLeft,
  ChevronRight,
  Users,
} from "lucide-react";

type EmployeeItem = { id: string; name: string; registration: string; workScheduleId: string | null; branchId: string | null };
type PolicyItem = {
  id: string;
  workScheduleId: string | null;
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
  overrides: allOverrides,
  units,
  holidayKeys,
  documents,
  baseSchedules,
  renataRollout,
}: {
  employees: EmployeeItem[];
  selectedEmployeeId: string;
  year: number;
  month: number;
  policies: PolicyItem[];
  overrides: OverrideItem[];
  units: {id: string; name: string; city: string | null}[];
  holidayKeys: string[];
  documents: DocumentItem[];
  baseSchedules: BaseSchedule[];
  renataRollout: boolean;
}) {
  const overrides = allOverrides.filter(o => o.status !== "cancelled");
  const [activeTab, setActiveTab] = useState<"calendario" | "rodizio" | "vigencias" | "documentos" | "relatorios">("calendario");
  const empId = selectedEmployeeId;
  const [overrideType, setOverrideType] = useState<string>("day_off_compensated");
  const router = useRouter();
  const [offDate, setOffDate] = useState("");
  const [linkedDate, setLinkedDate] = useState("");
  const [pickDate, setPickDate] = useState<"off" | "linked">("off");
  const [entry, setEntry] = useState("09:00");
  const [exit, setExit] = useState("13:00");
  const [breakIn, setBreakIn] = useState("");
  const [breakOut, setBreakOut] = useState("");
  const [treatment, setTreatment] = useState("paid_dispensation");
  const [selectedDate, setSelectedDate] = useState("");
  const toMinutes = (t: string) => { const [h,m] = t.split(":").map(Number); return h * 60 + m; };
  const timeValid = entry && exit && toMinutes(exit) > toMinutes(entry) &&
    ((!breakIn && !breakOut) || (!!breakIn && !!breakOut && toMinutes(entry) <= toMinutes(breakIn) && toMinutes(breakIn) < toMinutes(breakOut) && toMinutes(breakOut) <= toMinutes(exit)));
  const planned = timeValid ? toMinutes(exit) - toMinutes(entry) - (breakIn && breakOut ? toMinutes(breakOut) - toMinutes(breakIn) : 0) : 0;
  const hasCompensation = overrideType !== "day_off_granted";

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
  const [pFrom, setPFrom] = useState("2027-01-01");
  const [pTo, setPTo] = useState("2027-12-15");
  const [pEntry, setPEntry] = useState("08:00");
  const [pBreakStart, setPBreakStart] = useState("12:00");
  const [pBreakEnd, setPBreakEnd] = useState("13:36");
  const [pExit, setPExit] = useState("18:00");
  const [pBasis, setPBasis] = useState("EC nº 141/2026, Decreto nº 13.173/2026");

  const applyPreset42h = () => {
    setPName("Escala 5x2 — 42h (Etapa 1)");
    setPFrom("2027-01-01");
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

  const employee = employees.find(e => e.id === empId);
  const base = baseSchedules.find(s => s.id === employee?.workScheduleId);
  const findPolicyForDate = (dateKey: string) => resolveSchedulePolicy(policies, dateKey, base, renataRollout);
  const dayFor = (dateKey: string) => resolveBaseDay(dateKey, findPolicyForDate(dateKey), base);
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const activePolicy = findPolicyForDate(monthStart);
  const monthDays = Array.from({length: daysInMonth}, (_, i) => {
    const key = monthStart.slice(0, 8) + String(i + 1).padStart(2, "0");
    const ov = overrideByDate.get(key);
    if (ov?.status === "published") return { minutes: ov.overrideType === "day_off_compensated" || ov.overrideType === "day_off_granted" ? 0 : ov.plannedMinutes, holiday: false };
    return { minutes: holidaySet.has(key) ? 0 : dayFor(key).minutes, holiday: holidaySet.has(key) };
  });
  const monthMinutes = monthDays.reduce((sum, d) => sum + d.minutes, 0);
  const monthTitle = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
  const navigate = (y: number, m: number, employeeId = empId) => {
    setSelectedDate(""); setOffDate(""); setLinkedDate(""); setPickDate("off");
    const date = new Date(Date.UTC(y, m - 1, 1));
    router.push(`/app/admin/escalas?employeeId=${encodeURIComponent(employeeId)}&month=${date.getUTCMonth()+1}&year=${date.getUTCFullYear()}`, { scroll: false });
  };
  const normal = offDate ? dayFor(offDate).minutes : activePolicy?.dailyMinutes ?? dayFor(monthStart).minutes;
  const remaining = Math.max(0, normal - planned);
  const selectedOverride = overrideByDate.get(selectedDate);
  const chosenDay = selectedDate ? dayFor(selectedDate) : null;
  const selectDay = (key: string) => {
    setSelectedDate(key);
    if (overrideByDate.has(key)) return;
    if (pickDate === "linked" && hasCompensation) { setLinkedDate(key); setPickDate("off"); }
    else { setOffDate(key); if (hasCompensation) setPickDate("linked"); }
  };

  const empNameMap = new Map(employees.map((e) => [e.id, e.name]));

  return (
    <div className="space-y-6">
      {/* KPIs reais */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Colaboradores Ativos</p>
            <p className="mt-1 text-2xl font-bold text-ponto-black">{employees.length}</p>
          </CardContent>
        </Card>
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Jornada do mês selecionado</p>
            <p className="mt-1 text-2xl font-bold text-ponto-black">
              {activePolicy ? fmtMin(activePolicy.weeklyMinutes) : "—"}
            </p>
          </CardContent>
        </Card>
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Alterações publicadas no mês</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {overrides.filter((o) => o.status === "published").length}
            </p>
          </CardContent>
        </Card>
        <Card className="border-ponto-border">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ponto-muted">Rascunhos no mês</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">
              {overrides.filter((o) => o.status === "draft").length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Navegação por abas */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-ponto-border bg-white p-2 shadow-sm">
        <Button
          type="button"
          variant={activeTab === "calendario" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("calendario")}
        >
          <CalendarDays className="mr-1.5 h-4 w-4" />
          Calendário e folgas
        </Button>
        <Button type="button" variant={activeTab === "rodizio" ? "primary" : "ghost"} size="sm" onClick={() => setActiveTab("rodizio")}><Users className="mr-1.5 h-4 w-4" /> Rodízio de sábados</Button>
        <Button
          type="button"
          variant={activeTab === "vigencias" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("vigencias")}
        >
          <Clock className="mr-1.5 h-4 w-4" />
          Vigências e jornadas
        </Button>
        <Button
          type="button"
          variant={activeTab === "documentos" ? "primary" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("documentos")}
        >
          <FileText className="mr-1.5 h-4 w-4" />
          Documentos ({documents.length})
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
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
          <Card className="min-w-0 border-ponto-border shadow-sm">
            <CardHeader className="space-y-4 border-b border-ponto-border/50 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-ponto-muted">Planejamento mensal</p>
                  <CardTitle className="mt-1 text-xl capitalize">{monthTitle}</CardTitle>
                </div>
                <div className="flex items-center gap-1">
                  <Button type="button" size="sm" variant="secondary" aria-label="Mês anterior" onClick={() => navigate(year, month - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => { const today = new Date(); navigate(today.getFullYear(), today.getMonth()+1); }}>Hoje</Button>
                  <Button type="button" size="sm" variant="secondary" aria-label="Próximo mês" onClick={() => navigate(year, month + 1)}><ChevronRight className="h-4 w-4" /></Button>
                </div>
              </div>
              <form method="get" action="/app/admin/escalas" className="flex flex-wrap items-center gap-2">
                <label htmlFor="schedule-employee" className="flex items-center gap-1 text-xs font-medium text-ponto-muted"><Users className="h-4 w-4" /> Colaborador</label>
                <select id="schedule-employee"
                  name="employeeId"
                  value={empId}
                  onChange={(e) => { setSelectedDate(""); setOffDate(""); setLinkedDate(""); setPickDate("off"); navigate(year, month, e.target.value); }}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-ponto-border bg-white px-3 text-sm"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.registration})
                    </option>
                  ))}
                </select>
                <select key={`month-${year}-${month}`} aria-label="Mês" name="month" defaultValue={month} className="h-10 rounded-lg border border-ponto-border bg-white px-2 text-xs">{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Intl.DateTimeFormat("pt-BR",{month:"short",timeZone:"UTC"}).format(new Date(Date.UTC(2027,i,1)))}</option>)}</select>
                <Input key={`year-${year}`} aria-label="Ano" name="year" type="number" min={2020} max={2100} defaultValue={year} className="h-10 w-20 text-xs" />
                <Button type="submit" size="sm" variant="secondary">
                  Filtrar
                </Button>
              </form>
              {activePolicy && <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ponto-black">{activePolicy.name}</p>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-orange-700">{fmtMin(activePolicy.weeklyMinutes)} / semana</span>
                </div>
                <p className="mt-1 text-xs text-ponto-muted">{fmtMin(activePolicy.dailyMinutes)} por dia · Intervalo {fmtMin(activePolicy.breakMinutes)} · {activePolicy.workDays.length} dias de trabalho</p>
                {activePolicy.effectiveTo && <p className="mt-1 text-xs text-ponto-muted">Vigência até {fmtDateBR(activePolicy.effectiveTo)}. Os dias do mês seguem a vigência correspondente.</p>}
              </div>}
            </CardHeader>
            <CardContent className="p-3 sm:p-4">
              <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-ponto-border bg-slate-50 p-3 text-center"><div><p className="text-xs text-ponto-muted">Horas previstas</p><p className="text-lg font-bold">{fmtMin(monthMinutes)}</p></div><div><p className="text-xs text-ponto-muted">Dias de trabalho</p><p className="text-lg font-bold">{monthDays.filter(d => d.minutes > 0).length}</p></div><div><p className="text-xs text-ponto-muted">Feriados sem trabalho</p><p className="text-lg font-bold">{monthDays.filter(d => d.holiday).length}</p></div></div>
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ponto-muted">
                {[
                  ["bg-orange-400", "Jornada normal"], ["bg-slate-300", "Repouso"], ["bg-sky-400", "Feriado"],
                  ["bg-emerald-400", "Folga programada"], ["bg-amber-400", "Compensação"]
                ].map(([color, label]) => <span key={label} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${color}`} />{label}</span>)}
              </div>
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
                  <div key={`empty-${i}`} className="min-h-[74px] rounded-lg bg-slate-50/60 sm:min-h-[92px]" />
                ))}
                {Array.from({ length: daysInMonth }, (_, idx) => {
                  const day = idx + 1;
                  const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const ov = overrideByDate.get(key);
                  const isHol = holidaySet.has(key);
                  const dayPlan = dayFor(key);
                  const isWork = dayPlan.isWorkDay;
                  const dailyMin = dayPlan.minutes;

                  let badge = isWork ? fmtMin(dailyMin) : "Folga";
                  let bg = isWork ? "bg-white border-ponto-border text-ponto-black" : "bg-slate-50 border-slate-200 text-ponto-muted";

                  if (isHol) {
                    badge = "Feriado";
                    bg = "bg-sky-50 border-sky-200 text-sky-800";
                  }
                  if (ov) {
                    if (ov.overrideType === "day_off_compensated" || ov.overrideType === "day_off_granted") {
                      badge = isSaturdayRotation(ov.reason) ? (ov.status === "draft" ? "Rodízio (rasc.)" : "Folga rodízio") : ov.status === "draft" ? "Folga (Rasc.)" : "Folga Prog.";
                      bg = "bg-emerald-50 border-emerald-300 text-emerald-800";
                    } else {
                      badge = `${ov.status === "draft" ? "Rasc. " : isSaturdayRotation(ov.reason) ? "Rodízio " : "Comp. "}${fmtMin(ov.plannedMinutes)}`;
                      bg = "bg-amber-50 border-amber-300 text-amber-900";
                    }
                  }

                  return (
                    <button type="button" key={key} onClick={() => selectDay(key)}
                      aria-label={`${fmtDateBR(key)} — ${badge}`}
                      aria-pressed={selectedDate === key}
                      className={`relative flex min-h-[74px] min-w-0 flex-col justify-between rounded-lg border p-2 text-left transition hover:border-orange-400 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:min-h-[92px] ${bg} ${selectedDate === key || offDate === key || linkedDate === key ? "ring-2 ring-orange-500 ring-offset-1" : ""}`}>
                      <span className="flex items-center justify-between gap-1 text-xs font-semibold sm:text-sm">{day}{isWork && !ov && !isHol && <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />}</span>
                      <span className="break-words text-[10px] font-semibold leading-tight sm:text-sm">{badge}</span>
                      {isWork && !ov && !isHol && dayPlan.entryTime && dayPlan.exitTime && <span className="hidden text-[10px] text-ponto-muted sm:block">{dayPlan.entryTime.slice(0,5)} – {dayPlan.exitTime.slice(0,5)}</span>}
                      {(offDate === key || linkedDate === key) && !ov && <span className="text-[9px] font-medium text-orange-700">{offDate === key ? "Folga selecionada" : "Compensação"}</span>}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 rounded-xl border border-ponto-border bg-slate-50/50 p-3 text-sm">
                {selectedDate ? <>
                  <p className="font-semibold">{fmtDateBR(selectedDate)} · {selectedOverride ? selectedOverride.status === "draft" ? "Rascunho" : "Alteração publicada" : holidaySet.has(selectedDate) ? "Feriado" : chosenDay?.isWorkDay ? "Jornada normal" : "Repouso semanal"}</p>
                  <p className="mt-1 text-xs text-ponto-muted">{selectedOverride ? selectedOverride.reason : chosenDay?.isWorkDay && !holidaySet.has(selectedDate) ? `${fmtMin(chosenDay.minutes)} de jornada prevista` : "Sem jornada normal prevista."}</p>
                  {selectedOverride?.linkedDate && <p className="mt-1 text-xs text-ponto-muted">Data vinculada: {fmtDateBR(selectedOverride.linkedDate)}</p>}
                </> : <p className="text-xs text-ponto-muted">Selecione uma data no calendário para consultar a jornada ou preencher o agendamento ao lado.</p>}
              </div>
            </CardContent>
          </Card>

          {/* Formulário Manual de Folga / Compensação */}
          <Card className="border-ponto-border">
            <CardHeader className="border-b border-ponto-border/50 pb-4">
              <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-100 text-orange-700"><Plus className="h-5 w-5" /></span><div><CardTitle className="text-base">Agendar alteração</CardTitle><p className="mt-1 text-xs text-ponto-muted">Escolha as datas manualmente.</p></div></div>
            </CardHeader>
            <CardContent className="p-4">
              <form action={overrideAction} className="space-y-3">
                <input type="hidden" name="employeeId" value={empId} />
                <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900"><p className="font-semibold">{employee?.name ?? "Selecione um colaborador"}</p><p className="mt-1">{pickDate === "linked" && hasCompensation ? "Próximo passo: selecione o dia de trabalho compensatório." : "Selecione a data da folga no calendário ou no campo abaixo."}</p></div>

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
                    onChange={(e) => { setOverrideType(e.target.value); setPickDate("off"); if(e.target.value === "day_off_granted") setLinkedDate(""); }}
                    className="h-9 w-full rounded-md border border-ponto-border bg-white px-2 text-xs"
                  >
                    <option value="day_off_compensated">Folga com compensação (integral ou parcial)</option>
                    <option value="day_off_granted">Folga concedida sem compensação</option>
                    <option value="rest_exchange">Transferência de repouso semanal</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-ponto-muted">Data da folga *</label>
                  <Input name="overrideDate" type="date" value={offDate} onFocus={() => setPickDate("off")} onChange={e => {setOffDate(e.target.value); setPickDate("linked");}} required className="h-10 text-sm" />
                </div>

                {(overrideType === "day_off_compensated" || overrideType === "rest_exchange") && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ponto-muted">
                        Data vinculada de compensação *
                      </label>
                      <Input name="linkedDate" type="date" value={linkedDate} onFocus={() => setPickDate("linked")} onChange={e => setLinkedDate(e.target.value)} required className="h-10 text-sm" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Entrada *</label>
                        <Input name="entryTime" type="time" value={entry} onChange={e=>setEntry(e.target.value)} required className="h-10 text-sm" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Saída *</label>
                        <Input name="exitTime" type="time" value={exit} onChange={e=>setExit(e.target.value)} required className="h-10 text-sm" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Início intervalo</label>
                        <Input name="breakStart" type="time" value={breakIn} onChange={e=>setBreakIn(e.target.value)} className="h-10 text-sm" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ponto-muted">Fim intervalo</label>
                        <Input name="breakEnd" type="time" value={breakOut} onChange={e=>setBreakOut(e.target.value)} className="h-10 text-sm" />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-ponto-muted">
                        Tratamento de horas restantes (se parcial)
                      </label>
                      <select
                        name="remainingTreatment"
                        className="h-9 w-full rounded-md border border-ponto-border bg-white px-2 text-xs"
                        value={treatment} onChange={e=>setTreatment(e.target.value)}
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
                        placeholder="Identificação da CCT/ACT ou fundamento aplicável"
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

                {hasCompensation && offDate && <div className="rounded-xl border border-ponto-border bg-slate-50 p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ponto-muted">Resumo da programação</p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div><p className="text-[11px] text-ponto-muted">Dispensada</p><p className="text-lg font-bold">{fmtMin(normal)}</p></div>
                    <div><p className="text-[11px] text-ponto-muted">Compensação</p><p className="text-lg font-bold text-orange-700">{fmtMin(planned)}</p></div>
                    <div><p className="text-[11px] text-ponto-muted">{treatment === "paid_dispensation" ? "Abono" : "Restante"}</p><p className="text-lg font-bold">{fmtMin(remaining)}</p></div>
                  </div>
                  {!timeValid && <p className="mt-2 text-xs text-red-700">Confira os horários e intervalos informados.</p>}
                  <p className="mt-2 text-xs text-ponto-muted">Horas previstas, não realizadas. A publicação depende das regras e autorizações aplicáveis.</p>
                </div>}
                <div className="flex gap-2 pt-2">
                  <Button type="submit" name="targetStatus" value="draft" disabled={!empId || !offDate || (hasCompensation && (!timeValid || !linkedDate || linkedDate === offDate))} variant="secondary" size="sm" className="flex-1">
                    Salvar Rascunho
                  </Button>
                  <Button type="submit" name="targetStatus" value="published" disabled={!empId || !offDate || (hasCompensation && (!timeValid || !linkedDate || linkedDate === offDate))} size="sm" className="flex-1">
                    Publicar Escala
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "rodizio" && <SaturdayRotationPanel key={`${year}-${month}`} employees={employees} units={units} overrides={allOverrides} documents={documents} year={year} month={month} holidayKeys={holidayKeys} onNavigate={(y,m)=>navigate(y,m)} />}

      {activeTab === "vigencias" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-ponto-border">
            <CardHeader className="border-b border-ponto-border/50 pb-4">
              <CardTitle className="text-base">Nova Vigência de Jornada (5x2)</CardTitle>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={applyPreset42h}>
                  Modelo 42h (01/01/2027–15/12/2027)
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
                  Nenhuma vigência personalizada cadastrada. O padrão empresarial, quando aplicável, é usado automaticamente. Use os modelos acima para publicar uma vigência específica.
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
                        {o.status === "draft" && !isSaturdayRotation(o.reason) && (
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
                        {!isSaturdayRotation(o.reason) && <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            await cancelScheduleOverrideAction(o.id);
                            window.location.reload();
                          }}
                        >
                          Cancelar
                        </Button>}
                        {isSaturdayRotation(o.reason) && <Button type="button" size="sm" variant="ghost" onClick={()=>setActiveTab("rodizio")}>Gerenciar rodízio</Button>}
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
