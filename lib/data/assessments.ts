import "server-only";
import type { AppContext } from "@/lib/auth/context";
import { allowDraft } from "@/lib/env";
import { analyze, ageAt, ENGINE_VERSION, type AnalysisOutput, type ReferenceStandard } from "@/lib/engines/analysis";
import { extractMetrics, type StoredResult } from "@/lib/engines/scoring";
import type { Metrics } from "@/lib/engines/metrics";
import { getConsentStatus, getLatestHealth, getMember, toHealthInput } from "./members";

type DB = AppContext["supabase"];

export interface SessionRow {
  id: string;
  organization_id: string;
  member_id: string;
  session_type: "pre" | "mid" | "post";
  baseline_session_id: string | null;
  program_id: string | null;
  assessed_at: string;
  location: string | null;
  assessor_id: string | null;
  staff_comment: string | null;
  created_at: string;
}

export interface ResultRow extends StoredResult {
  id: string;
  session_id: string;
  version: number;
  is_current: boolean;
  created_at: string;
  created_by: string | null;
}

export interface AnalysisRow extends AnalysisOutput {
  id: string;
  session_id: string;
  member_id: string;
  age_at_assessment: number;
  metrics: Metrics;
  engine_version: string;
  created_at: string;
}

export async function loadStandards(db: DB): Promise<ReferenceStandard[]> {
  const { data } = await db.from("reference_standards").select("*").neq("validation_status", "retired");
  return (data ?? []).map((s) => ({
    ...s,
    cutoff_value: s.cutoff_value === null ? null : Number(s.cutoff_value),
    mdc: s.mdc === null ? null : Number(s.mdc),
    mcid: s.mcid === null ? null : Number(s.mcid),
  })) as ReferenceStandard[];
}

export async function getSession(db: DB, id: string): Promise<SessionRow | null> {
  const { data } = await db.from("assessment_sessions").select("*").eq("id", id).maybeSingle();
  return (data as SessionRow) ?? null;
}

export async function getCurrentResults(db: DB, sessionId: string): Promise<ResultRow[]> {
  const { data } = await db.from("assessment_results").select("*").eq("session_id", sessionId).eq("is_current", true);
  return ((data ?? []) as ResultRow[]).map((r) => ({ ...r, value: r.value === null ? null : Number(r.value) }));
}

export async function getCurrentAnalysis(db: DB, sessionId: string): Promise<AnalysisRow | null> {
  const { data } = await db
    .from("analysis_results")
    .select("*")
    .eq("session_id", sessionId)
    .eq("is_current", true)
    .maybeSingle();
  return (data as AnalysisRow) ?? null;
}

/**
 * ANL-001~009: 회차 분석 실행. 이전 분석은 is_current=false 로 보존하고 새 결과를 저장한다.
 * 입력값 스냅샷과 적용 기준(버전 포함)을 함께 저장해 재현할 수 있게 한다.
 */
export async function runAnalysis(ctx: AppContext & { org: { id: string } }, sessionId: string) {
  const db = ctx.supabase;
  const session = await getSession(db, sessionId);
  if (!session) throw new Error("평가 회차를 찾을 수 없습니다.");
  const member = await getMember(db, session.member_id);
  if (!member) throw new Error("회원을 찾을 수 없습니다.");

  const [results, standards, health, consent] = await Promise.all([
    getCurrentResults(db, sessionId),
    loadStandards(db),
    getLatestHealth(db, member.id),
    getConsentStatus(db, member.id),
  ]);

  const { metrics, notes } = extractMetrics(results);
  const age = ageAt(member.birth_date, session.assessed_at);
  const out = analyze({
    age,
    sex: member.sex,
    educationYears: member.education_years,
    metrics,
    standards,
    health: toHealthInput(health),
    hasSensitiveConsent: consent.sensitive?.granted === true,
    allowDraft: allowDraft(),
  });

  await db.from("analysis_results").update({ is_current: false }).eq("session_id", sessionId).eq("is_current", true);
  const { error } = await db.from("analysis_results").insert({
    organization_id: ctx.org.id,
    session_id: sessionId,
    member_id: member.id,
    age_at_assessment: age,
    metrics,
    findings: { ...out.findings, _notes: notes },
    cognitive_status: out.cognitive_status,
    physical_status: out.physical_status,
    function_type: out.function_type,
    hold_reasons: out.hold_reasons,
    priorities: out.priorities,
    safety_flags: out.safety_flags,
    uses_draft_standards: out.uses_draft_standards,
    engine_version: ENGINE_VERSION,
    created_by: ctx.userId,
  });
  if (error) throw new Error(`분석 결과를 저장하지 못했습니다: ${error.message}`);
}

export function analysisNotes(a: AnalysisRow | null): string[] {
  const n = (a?.findings as Record<string, unknown> | undefined)?._notes;
  return Array.isArray(n) ? (n as string[]) : [];
}
