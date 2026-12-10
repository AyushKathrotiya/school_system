import { getCurrentUser } from "@/lib/auth/session";
import { templateCsv, type ImportKind } from "@/lib/services/importer";

/** CSV template download (office only). */
export async function GET(_req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && user.role !== "principal")) return new Response("Forbidden", { status: 403 });
  const { kind } = await ctx.params;
  if (kind !== "students" && kind !== "teachers") return new Response("Not found", { status: 404 });
  return new Response("﻿" + templateCsv(kind as ImportKind), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${kind}-template.csv"`,
      "cache-control": "no-store",
    },
  });
}
