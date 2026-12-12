import { logAccess } from "@/lib/audit";
import { orgUserOrNull } from "@/lib/auth/context";
import { recordReport } from "@/lib/data/reports";
import { computeProgramStats, statsToCsv } from "@/lib/data/statistics";

export const dynamic = "force-dynamic";

/** 명세서 8.2 GET /api/statistics/programs/{id} — JSON, ?format=csv 이면 CSV (STA-012) */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgUserOrNull();
  if (!ctx) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const stats = await computeProgramStats(ctx.supabase, id);
  if (!stats) return Response.json({ error: "not_found" }, { status: 404 });

  const format = new URL(req.url).searchParams.get("format");
  if (format === "csv") {
    await logAccess(ctx.supabase, "export", "programs", id, { format: "csv" });
    await recordReport(ctx, { report_type: "organization_csv", program_id: id });
    return new Response(statsToCsv(stats), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`성과분석_${stats.program.name}.csv`)}`,
        "Cache-Control": "no-store",
      },
    });
  }
  await logAccess(ctx.supabase, "select", "programs", id, { format: "json" });
  return Response.json(stats, { headers: { "Cache-Control": "no-store" } });
}
