import { renderToBuffer } from "@react-pdf/renderer";
import { logAccess } from "@/lib/audit";
import { orgUserOrNull } from "@/lib/auth/context";
import { loadIndividualReport, loadLogo, recordReport } from "@/lib/data/reports";
import { pdfResponse } from "@/lib/pdf/common";
import { IndividualReportPdf } from "@/lib/pdf/individual-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** RPT-005: 개인 결과지 PDF */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgUserOrNull();
  if (!ctx) return new Response("권한이 없습니다.", { status: 401 });
  const { id } = await params;
  const d = await loadIndividualReport(ctx, id);
  if (!d) return new Response("평가 결과를 찾을 수 없습니다.", { status: 404 });

  await logAccess(ctx.supabase, "print", "assessment_sessions", id, { report: "individual" });
  await recordReport(ctx, { report_type: "individual", member_id: d.member.id, session_id: id });
  const buf = await renderToBuffer(<IndividualReportPdf d={d} logo={await loadLogo(ctx)} />);
  return pdfResponse(buf, `결과지_${d.member.member_no}_${d.session.assessed_at}.pdf`);
}
