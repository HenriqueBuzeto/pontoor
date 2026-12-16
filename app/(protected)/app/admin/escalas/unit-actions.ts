"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { auditLogs, branches, employees } from "@/lib/db/schema";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { getCurrentUser } from "@/lib/auth/server";
import { isAdmin } from "@/lib/auth/is-admin";
import { getTenantById } from "@/lib/repositories/tenants";
import { isRenataRollout } from "@/lib/services/schedule-policy";
import type { EscalaActionState } from "./actions";

const normalize = (s: string | null) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const configs = [
  { key: "colina", name: "Ótica Renata - Colina", code: "COLINA", city: "Colina" },
  { key: "jaborandi", name: "Ótica Renata - Jaborandi", code: "JABORANDI", city: "Jaborandi" },
] as const;
class UnitSetupError extends Error {}

export async function configureRenataUnitsAction(_prev: EscalaActionState, form: FormData): Promise<EscalaActionState> {
  const tenantId = await getCurrentTenantId();
  const user = await getCurrentUser();
  if (!tenantId || !user || !(await isAdmin())) return {error:"Sem permissão."};
  if (!isRenataRollout(await getTenantById(tenantId))) return {error:"Configuração disponível somente para a Ótica Renata."};
  if (form.get("confirm") !== "yes") return {error:"Confirme a distribuição das unidades."};
  const chosen = new Set(form.getAll("jaborandi").map(String));
  const roster = new Set(form.getAll("roster").map(String));
  try {
    await getDb().transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId + ":renata-unit-setup"}))`);
      const staff = await tx.select({id:employees.id,branchId:employees.branchId}).from(employees)
        .where(and(eq(employees.tenantId,tenantId),eq(employees.status,"active"),isNull(employees.deletedAt))).for("update");
      if (!staff.length || roster.size !== staff.length || staff.some(e=>!roster.has(e.id)))
        throw new UnitSetupError("A lista de colaboradores mudou. Atualize a página e confira a distribuição.");
      if (!chosen.size || chosen.size >= staff.length || [...chosen].some(id=>!staff.some(e=>e.id===id)))
        throw new UnitSetupError("Selecione os colaboradores de Jaborandi; os demais ficarão em Colina.");
      const existing = await tx.select({id:branches.id,name:branches.name,code:branches.code,city:branches.city,state:branches.state,active:branches.active}).from(branches).where(eq(branches.tenantId,tenantId)).for("update");
      const ids: Record<string,string> = {};
      for (const config of configs) {
        const matches = existing.filter(b => normalize(b.code)===config.key || normalize(b.name)===normalize(config.name) || normalize(b.name)===config.key);
        if (matches.length > 1) throw new UnitSetupError("Há unidades duplicadas no cadastro. Nenhum dado foi alterado.");
        if (matches.length) {
          const b = matches[0];
          ids[config.key] = b.id;
          if (b.name!==config.name || b.code!==config.code || b.city!==config.city || b.state!=="SP" || !b.active) {
            await tx.update(branches).set({name:config.name,code:config.code,city:config.city,state:"SP",active:true,updatedAt:new Date()}).where(and(eq(branches.tenantId,tenantId),eq(branches.id,b.id)));
            await tx.insert(auditLogs).values({tenantId,userId:user.id,action:"update_branch",entity:"branches",entityId:b.id,before:{name:b.name,code:b.code,city:b.city,state:b.state,active:b.active},after:{name:config.name,code:config.code,city:config.city,state:"SP",active:true}});
          }
        } else {
          const [b] = await tx.insert(branches).values({tenantId,name:config.name,code:config.code,city:config.city,state:"SP",timezone:"America/Sao_Paulo",active:true}).returning({id:branches.id});
          if (!b) throw new UnitSetupError("Não foi possível cadastrar a unidade.");
          ids[config.key] = b.id;
          await tx.insert(auditLogs).values({tenantId,userId:user.id,action:"create_branch",entity:"branches",entityId:b.id,after:{name:config.name,code:config.code,city:config.city,state:"SP"}});
        }
      }
      if (ids.colina===ids.jaborandi) throw new UnitSetupError("As duas unidades precisam ser diferentes.");
      if (staff.some(e=>e.branchId && e.branchId!==ids.colina && e.branchId!==ids.jaborandi))
        throw new UnitSetupError("Há colaboradores vinculados a outras unidades. Nenhum cadastro foi modificado.");
      for (const e of staff) {
        const branchId=chosen.has(e.id)?ids.jaborandi:ids.colina;
        if (e.branchId===branchId) continue;
        await tx.update(employees).set({branchId,updatedAt:new Date()}).where(and(eq(employees.tenantId,tenantId),eq(employees.id,e.id)));
        await tx.insert(auditLogs).values({tenantId,userId:user.id,action:"assign_employee_branch",entity:"employees",entityId:e.id,before:{branchId:e.branchId},after:{branchId,unit:chosen.has(e.id)?configs[1].name:configs[0].name}});
      }
    });
    for (const path of ["/app/admin/escalas","/app/admin","/app/admin/colaboradores","/app/espelho","/app/banco-horas","/app/admin/banco-horas","/app"]) revalidatePath(path);
    return {success:true,message:"Unidades cadastradas e colaboradores vinculados com sucesso."};
  } catch (error) {
    if (!(error instanceof UnitSetupError)) console.error("[unit-setup]",error);
    return {error:error instanceof UnitSetupError?error.message:"Não foi possível cadastrar as unidades. A transação foi desfeita."};
  }
}
