import "server-only";
import type { AppContext, OrgInfo } from "@/lib/auth/context";
import { getCurrentAnalysis, getCurrentResults, getSession } from "./assessments";
import { getMember } from "./members";
import { getPlan } from "./plans";

type Ctx = AppContext & { org: OrgInfo };

export async function loadLogo(ctx: Ctx): Promise<Buffer | null> {
  if (!ctx.org.logo_path) return null;
  const { data } = await ctx.supabase.storage.from("org-assets").download(ctx.org.logo_path);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

/** 개인별 결과지 데이터 (RPT-001, RPT-007) */
export async function loadIndividualReport(ctx: Ctx, sessionId: string) {
  const db = ctx.supabase;
  const session = await getSession(db, sessionId);
  if (!session) return null;
  const [member, analysis, results, assessor] = await Promise.all([
    getMember(db, session.member_id),
    getCurrentAnalysis(db, sessionId),
    getCurrentResults(db, sessionId),
    session.assessor_id ? db.from("users").select("name").eq("id", session.assessor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!member) return null;

  // 관리 방향: 이 평가에 근거해 승인된 프로그램이 있으면 그 운동 구성을 표시
  let plan: Awaited<ReturnType<typeof getPlan>> = null;
  if (analysis) {
    const { data: p } = await db
      .from("exercise_plans")
      .select("id")
      .eq("analysis_id", analysis.id)
      .eq("status", "approved")
      .order("approved_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (p) plan = await getPlan(db, p.id);
  }
  return {
    org: ctx.org,
    session,
    member,
    analysis,
    results,
    assessorName: (assessor.data as { name: string } | null)?.name ?? null,
    plan,
  };
}

export async function recordReport(
  ctx: Ctx,
  row: { report_type: "individual" | "plan" | "organization" | "organization_csv"; member_id?: string; session_id?: string; plan_id?: string; program_id?: string },
) {
  await ctx.supabase.from("reports").insert({ ...row, organization_id: ctx.org.id, generated_by: ctx.userId });
}
