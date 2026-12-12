import { renderToBuffer } from "@react-pdf/renderer";
import { logAccess } from "@/lib/audit";
import { orgUserOrNull } from "@/lib/auth/context";
import { getMember } from "@/lib/data/members";
import { getPlan } from "@/lib/data/plans";
import { loadLogo, recordReport } from "@/lib/data/reports";
import { pdfResponse } from "@/lib/pdf/common";
import { PlanReportPdf } from "@/lib/pdf/plan-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** EXR-010: 운동 프로그램 PDF */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgUserOrNull();
  if (!ctx) return new Response("권한이 없습니다.", { status: 401 });
  const { id } = await params;
  const found = await getPlan(ctx.supabase, id);
  if (!found) return new Response("프로그램을 찾을 수 없습니다.", { status: 404 });
  const member = await getMember(ctx.supabase, found.plan.member_id);
  if (!member) return new Response("회원을 찾을 수 없습니다.", { status: 404 });
  const { data: approver } = found.plan.approved_by
    ? await ctx.supabase.from("users").select("name").eq("id", found.plan.approved_by).maybeSingle()
    : { data: null };

  await logAccess(ctx.supabase, "print", "exercise_plans", id, { report: "plan" });
  await recordReport(ctx, { report_type: "plan", member_id: member.id, plan_id: id });
  const buf = await renderToBuffer(
    <PlanReportPdf
      orgName={ctx.org.name}
      member={member}
      plan={found.plan}
      items={found.items}
      approverName={(approver as { name: string } | null)?.name ?? null}
      logo={await loadLogo(ctx)}
    />,
  );
  return pdfResponse(buf, `운동프로그램_${member.member_no}.pdf`);
}
