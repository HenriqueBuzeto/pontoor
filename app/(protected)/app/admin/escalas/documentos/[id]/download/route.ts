import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { scheduleDocuments } from "@/lib/db/schema";
import { getCurrentTenantId } from "@/lib/auth/get-tenant";
import { isAdmin } from "@/lib/auth/is-admin";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const tenantId = await getCurrentTenantId();
  if (!tenantId) return new Response("Sem tenant.", { status: 401 });
  if (!(await isAdmin())) return new Response("Sem permissão.", { status: 403 });

  const { id } = await context.params;
  const db = getDb();
  const [doc] = await db
    .select()
    .from(scheduleDocuments)
    .where(and(eq(scheduleDocuments.tenantId, tenantId), eq(scheduleDocuments.id, id)))
    .limit(1);

  if (!doc || !doc.signedFileData) {
    return new Response("Documento assinado não encontrado.", { status: 404 });
  }

  const buffer = Buffer.from(doc.signedFileData, "base64");
  const fileName = doc.signedFileName ?? `termo-assinado-v${doc.version}.pdf`;
  const mime = doc.signedFileMime ?? "application/pdf";

  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
