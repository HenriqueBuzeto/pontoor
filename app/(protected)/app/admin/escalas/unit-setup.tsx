"use client";

import { useActionState, useState } from "react";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { configureRenataUnitsAction } from "./unit-actions";
import type { EscalaActionState } from "./actions";

type Staff = {id:string;name:string;registration:string;branchId:string|null};
type Unit = {id:string;name:string;city:string|null};
export function RenataUnitSetup({staff,units}:{staff:Staff[];units:Unit[]}) {
  const jaborandi = units.find(u=>u.city?.toLowerCase()==="jaborandi");
  const [chosen,setChosen]=useState<string[]>(staff.filter(e=>jaborandi && e.branchId===jaborandi.id).map(e=>e.id));
  const [confirm,setConfirm]=useState(false);
  const [state,action,pending]=useActionState<EscalaActionState,FormData>(configureRenataUnitsAction,{});
  return <Card className="border-orange-200">
    <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-5 w-5 text-ponto-orange"/> Configurar unidades da Ótica Renata</CardTitle><p className="text-sm text-ponto-muted">Selecione quem pertence a Jaborandi. Todos os demais colaboradores ativos serão vinculados a Colina. Os registros de ponto, documentos e jornadas já cadastrados serão preservados.</p></CardHeader>
    <CardContent><form action={action} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">{staff.map(e=><label key={e.id} className="flex items-center gap-3 rounded-lg border border-ponto-border p-3 text-sm"><input type="hidden" name="roster" value={e.id}/><input type="checkbox" name="jaborandi" value={e.id} checked={chosen.includes(e.id)} onChange={ev=>{setChosen(old=>ev.target.checked?[...old,e.id]:old.filter(id=>id!==e.id));setConfirm(false);}}/><span><strong className="block">{e.name}</strong><span className="text-xs text-ponto-muted">{chosen.includes(e.id)?"Jaborandi":"Colina"} · {e.registration}</span></span></label>)}</div>
      <p className="text-sm font-medium">Jaborandi: {chosen.length} · Colina: {staff.length-chosen.length}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confirmo a distribuição acima.</label>
      {state.error&&<p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.success&&<p role="status" className="text-sm text-emerald-700">{state.message}</p>}
      <Button type="submit" disabled={pending||!confirm||!chosen.length||chosen.length>=staff.length}>{pending?"Cadastrando…":"Cadastrar unidades e vincular equipe"}</Button>
    </form></CardContent>
  </Card>;
}
