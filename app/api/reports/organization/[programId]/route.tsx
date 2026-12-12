import { renderToBuffer } from "@react-pdf/renderer";
import { logAccess } from "@/lib/audit";
import { orgUserOrNull } from "@/lib/auth/context";
import { loadLogo, recordReport } from "@/lib/data/reports";
import { computeProgramStats } from "@/lib/data/statistics";
import { pdfResponse } from "@/lib/pdf/common";
import { OrgReportPdf } from "@/lib/pdf/org-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** STA-012: 기관 성과보고서 PDF */
export async function GET(_req: Request, { params }: { params: Promise<{ programId: string }> }) {
  const ctx = await orgUserOrNull();
  if (!ctx) return new Response("권한이 없습니다.", { status: 401 });
  const { programId } = await params;
  const stats = await computeProgramStats(ctx.supabase, programId);
  if (!stats) return new Response("프로그램을 찾을 수 없습니다.", { status: 404 });

  await logAccess(ctx.supabase, "print", "programs", programId, { report: "organization" });
  await recordReport(ctx, { report_type: "organization", program_id: programId });
  const buf = await renderToBuffer(<OrgReportPdf orgName={ctx.org.name} stats={stats} logo={await loadLogo(ctx)} />);
  return pdfResponse(buf, `성과보고서_${stats.program.name}.pdf`);
}
