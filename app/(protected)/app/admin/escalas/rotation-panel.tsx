"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, FileText, Plus, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveSaturdayRotationAction } from "./rotation-actions";
import { isSaturdayRotation, ROTATION_PREFIX, validRotationDates, shiftDate, rotationToday } from "@/lib/services/saturday-rotation";
import type { EscalaActionState } from "./actions";

type Employee = {id:string;name:string;registration:string;branchId:string|null};
type Rotation = {id:string;employeeId:string;overrideDate:string;linkedDate:string|null;overrideType:string;reason:string;status:string;entryTime:string|null;exitTime:string|null;breakStart:string|null;breakEnd:string|null;collectiveAgreement:string|null};
type Doc = {id:string;overrideId:string;status:string;version:number};
type Props = {employees:Employee[];units:{id:string;name:string;city:string|null}[];overrides:Rotation[];documents:Doc[];year:number;month:number;holidayKeys:string[];onNavigate:(year:number,month:number)=>void};
const br = (d:string|null) => d ? d.split("-").reverse().join("/") : "—";
const dayLabel = (d:string) => new Intl.DateTimeFormat("pt-BR",{weekday:"long",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"));
export function SaturdayRotationPanel({employees,units,overrides,documents,year,month,holidayKeys,onNavigate}:Props) {
  const groups = Array.from(new Set(employees.map(e=>e.branchId??"unassigned")));
  const [unit,setUnit] = useState(groups[0]??"unassigned");
  const staff = employees.filter(e=>(e.branchId??"unassigned")===unit);
  const names = new Map(employees.map(e=>[e.id,e.name]));
  const [employeeId,setEmployeeId]=useState("");
  const [saturday,setSaturday]=useState("");
  const [dayOff,setDayOff]=useState("");
  const [rotationId,setRotationId]=useState("");
  const [entry,setEntry]=useState("08:00"),[bs,setBs]=useState("12:00"),[be,setBe]=useState("13:36"),[exit,setExit]=useState("18:00");
  const [reason,setReason]=useState("Atendimento em rodízio da unidade"),[basis,setBasis]=useState("");
  const [state,action,pending]=useActionState<EscalaActionState,FormData>(saveSaturdayRotationAction,{});
  const [cancelState,cancelAction,cancelling]=useActionState<EscalaActionState,FormData>(saveSaturdayRotationAction,{});
  const prefix=year+"-"+String(month).padStart(2,"0")+"-";
  const saturdays=Array.from({length:new Date(Date.UTC(year,month,0)).getUTCDate()},(_,i)=>prefix+String(i+1).padStart(2,"0")).filter(d=>new Date(d+"T12:00:00Z").getUTCDay()===6);
  const rotations=overrides.filter(o=>o.overrideType==="day_off_compensated" && isSaturdayRotation(o.reason) && o.linkedDate?.startsWith(prefix) && staff.some(e=>e.id===o.employeeId));
  const active=rotations.filter(o=>o.status!=="cancelled");
  const historical=rotations.filter(o=>o.status==="cancelled");
  const today=rotationToday();
  function reset(sat=""){setRotationId("");setEmployeeId("");setSaturday(sat);setDayOff("");setEntry("08:00");setBs("12:00");setBe("13:36");setExit("18:00");setReason("Atendimento em rodízio da unidade");setBasis("");}
  useEffect(()=>{if(state.success)reset();},[state]);
  useEffect(()=>{if(cancelState.success)reset();},[cancelState]);
  function edit(o:Rotation){setRotationId(o.id);setEmployeeId(o.employeeId);setSaturday(o.linkedDate??"");setDayOff(o.overrideDate);setEntry(o.entryTime??"08:00");setBs(o.breakStart??"12:00");setBe(o.breakEnd??"13:36");setExit(o.exitTime??"18:00");setReason(o.reason.slice(ROTATION_PREFIX.length));setBasis(o.collectiveAgreement??"");}
  const min=(t:string)=>{const [h,m]=t.split(":").map(Number);return h*60+m;};
  const interval=min(be)-min(bs), worked=min(exit)-min(entry)-interval;
  const valid=!!employeeId&&validRotationDates(saturday,dayOff)&&dayOff>today&&saturday>today&&worked===504&&interval===96&&min(entry)<min(bs)&&min(be)<min(exit)&&!holidayKeys.includes(dayOff)&&!holidayKeys.includes(saturday);
  const offOptions=saturday?Array.from({length:5},(_,i)=>shiftDate(saturday,i-5)):[];
  function navigation(delta:number){const d=new Date(Date.UTC(year,month-1+delta,1));onNavigate(d.getUTCFullYear(),d.getUTCMonth()+1);}
  return <div className="space-y-4">
    <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-orange-900"><Clock className="h-4 w-4"/> Rodízio 5x2 · troca integral de jornada</div><p className="mt-1 text-sm text-ponto-muted">Escolha manualmente uma colaboradora por sábado na unidade e uma folga de segunda a sexta da mesma semana. O domingo permanece livre. São 8h24 de trabalho e 1h36 de almoço, sem diferença de horas prevista. A programação só vale após publicação.</p></div>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)]">
      <Card className="border-ponto-border min-w-0"><CardHeader className="border-b border-ponto-border/50 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs uppercase tracking-wide text-ponto-muted">Planejamento por unidade</p><CardTitle className="capitalize text-lg">{new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(Date.UTC(year,month-1,1)))}</CardTitle></div><div className="flex gap-1"><Button type="button" size="sm" variant="secondary" aria-label="Mês anterior" onClick={()=>navigation(-1)}><ChevronLeft className="h-4 w-4"/></Button><Button type="button" size="sm" variant="secondary" aria-label="Próximo mês" onClick={()=>navigation(1)}><ChevronRight className="h-4 w-4"/></Button></div></div>
        <label className="block text-xs text-ponto-muted">Unidade<select value={unit} onChange={e=>{setUnit(e.target.value);reset();}} className="mt-1 h-10 w-full rounded-lg border border-ponto-border bg-white px-3 text-sm">{groups.map(id=>{const u=units.find(x=>x.id===id);return <option key={id} value={id}>{u?[u.name,u.city].filter(Boolean).join(" · "):"Empresa / sem unidade cadastrada"}</option>;})}</select></label>
        <div className="grid grid-cols-3 gap-2 text-center text-xs"><div className="rounded-lg bg-slate-50 p-2">Sábados<strong className="block text-lg">{saturdays.length}</strong></div><div className="rounded-lg bg-slate-50 p-2">Programados<strong className="block text-lg">{active.length}</strong></div><div className="rounded-lg bg-slate-50 p-2">Publicados<strong className="block text-lg">{active.filter(o=>o.status==="published").length}</strong></div></div>
      </CardHeader><CardContent className="divide-y divide-ponto-border/60 p-0">
      {saturdays.map(sat=>{const rows=active.filter(o=>o.linkedDate===sat);return <div key={sat} className="p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-3"><div className="rounded-lg bg-orange-50 px-3 py-2 text-center text-orange-800"><p className="text-[10px] font-medium">SÁB</p><p className="text-lg font-bold">{sat.slice(-2)}</p></div><div><p className="font-semibold text-sm">{br(sat)}</p><p className="text-xs text-ponto-muted">{holidayKeys.includes(sat)?"Feriado cadastrado":rows.length?"Colaboradora definida":"Sem colaboradora definida"}</p></div></div>{!rows.length&&<Button type="button" size="sm" variant="secondary" disabled={sat<=today||holidayKeys.includes(sat)} onClick={()=>reset(sat)}><Plus className="mr-1 h-4 w-4"/>Programar</Button>}</div>
      {rows.map(o=><div key={o.id} className="mt-3 rounded-lg border border-ponto-border bg-slate-50/60 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-sm">{names.get(o.employeeId)??"Colaboradora"}</p><span className={o.status==="published"?"text-xs font-semibold text-emerald-700":"text-xs font-semibold text-amber-700"}>{o.status==="published"?"Publicada":"Rascunho"}</span></div><p className="mt-1 text-xs text-ponto-muted">Folga: {br(o.overrideDate)} · {dayLabel(o.overrideDate)} · {o.entryTime}–{o.exitTime} (almoço {o.breakStart}–{o.breakEnd})</p><div className="mt-3 flex flex-wrap items-center gap-2">{o.status==="published"&&<a className="inline-flex items-center gap-1 rounded border border-ponto-border bg-white px-2 py-1 text-xs" target="_blank" rel="noopener noreferrer" href={"/app/admin/escalas/termo?id="+o.id}><FileText className="h-3.5 w-3.5"/>Termo / imprimir</a>}<Button type="button" size="sm" variant="secondary" disabled={o.overrideDate<=today} onClick={()=>edit(o)}>{o.status==="draft"?"Editar / publicar":"Alterar programação"}</Button><form action={cancelAction} onSubmit={e=>{if(!window.confirm("Cancelar esta programação e preservar seu histórico?"))e.preventDefault();}}><input type="hidden" name="rotationId" value={o.id}/><Button type="submit" name="operation" value="cancel" size="sm" variant="ghost" disabled={cancelling||o.overrideDate<=today}>Cancelar</Button></form></div></div>)}</div>;})}
      </CardContent></Card>
      <Card className="border-ponto-border"><CardHeader className="border-b border-ponto-border/50 pb-4"><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4 text-orange-600"/>{rotationId?"Alterar rodízio":"Nova programação"}</CardTitle><p className="text-xs text-ponto-muted">A alteração publicada será registrada como um novo termo; a anterior permanece no histórico.</p></CardHeader><CardContent className="p-4"><form action={action} className="space-y-3">
        <input type="hidden" name="rotationId" value={rotationId}/>
        <label className="block text-xs font-medium text-ponto-muted">Colaboradora<select required name="employeeId" value={employeeId} onChange={e=>setEmployeeId(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-ponto-border bg-white px-2 text-sm"><option value="">Selecione</option>{staff.map(e=><option key={e.id} value={e.id}>{e.name} ({e.registration})</option>)}</select></label>
        <label className="block text-xs font-medium text-ponto-muted">Sábado de trabalho<select required name="saturday" value={saturday} onChange={e=>{setSaturday(e.target.value);setDayOff("");}} className="mt-1 h-10 w-full rounded-md border border-ponto-border bg-white px-2 text-sm"><option value="">Selecione</option>{saturdays.map(d=><option key={d} value={d} disabled={d<=today||holidayKeys.includes(d)}>{br(d)}{holidayKeys.includes(d)?" — feriado":""}</option>)}</select></label>
        <label className="block text-xs font-medium text-ponto-muted">Folga integral (mesma semana)<select required name="dayOff" value={dayOff} onChange={e=>setDayOff(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-ponto-border bg-white px-2 text-sm"><option value="">Selecione</option>{offOptions.map(d=><option key={d} value={d} disabled={d<=today||holidayKeys.includes(d)}>{br(d)} — {dayLabel(d)}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-2">{([{label:"Entrada",name:"entryTime",value:entry,set:setEntry},{label:"Saída para almoço",name:"breakStart",value:bs,set:setBs},{label:"Retorno do almoço",name:"breakEnd",value:be,set:setBe},{label:"Saída",name:"exitTime",value:exit,set:setExit}]).map(f=><label key={f.name} className="block text-xs text-ponto-muted">{f.label}<Input required name={f.name} type="time" value={f.value} onChange={e=>f.set(e.target.value)} className="mt-1 h-10"/></label>)}</div>
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs"><div>Trabalho<strong className={worked===504?"block text-lg text-emerald-700":"block text-lg text-red-700"}>{Number.isFinite(worked)?Math.floor(worked/60)+"h"+String(Math.abs(worked%60)).padStart(2,"0"):"—"}</strong></div><div>Almoço<strong className={interval===96?"block text-lg text-emerald-700":"block text-lg text-red-700"}>{Number.isFinite(interval)?Math.floor(interval/60)+"h"+String(Math.abs(interval%60)).padStart(2,"0"):"—"}</strong></div></div>
        <label className="block text-xs font-medium text-ponto-muted">Motivo<Input name="reason" required value={reason} onChange={e=>setReason(e.target.value)} className="mt-1"/></label>
        <label className="block text-xs font-medium text-ponto-muted">Fundamento aplicável, se houver<Input name="collectiveAgreement" value={basis} onChange={e=>setBasis(e.target.value)} placeholder="Referência ao acordo ou à política aplicável" className="mt-1"/></label>
        {(state.error||cancelState.error)&&<p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{state.error||cancelState.error}</p>}
        {(state.success||cancelState.success)&&<p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{state.message||cancelState.message}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" name="operation" value="draft" variant="secondary" disabled={pending||!valid} className="flex-1">Salvar rascunho</Button><Button type="submit" name="operation" value="published" disabled={pending||!valid} className="flex-1">{pending?"Salvando…":"Publicar rodízio"}</Button></div>{rotationId&&<Button type="button" variant="ghost" className="w-full" onClick={()=>reset()}>Sair da edição</Button>}
      </form></CardContent></Card>
    </div>
    {historical.length>0&&<Card className="border-ponto-border"><CardHeader><CardTitle className="text-base">Histórico de programações substituídas ou canceladas</CardTitle></CardHeader><CardContent className="space-y-2">{historical.map(o=><div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ponto-border p-3 text-xs"><span>{names.get(o.employeeId)??o.employeeId} · sábado {br(o.linkedDate)} · folga {br(o.overrideDate)}</span><div className="flex flex-wrap gap-2"><a target="_blank" rel="noopener noreferrer" className="underline" href={"/app/admin/escalas/termo?id="+o.id}>Termo histórico</a>{documents.filter(d=>d.overrideId===o.id).map(d=><a key={d.id} className="underline" href={"/app/admin/escalas/documentos/"+d.id+"/download"}>Via arquivada v{d.version}</a>)}</div></div>)}</CardContent></Card>}
  </div>;
}
