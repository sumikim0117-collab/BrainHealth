"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { orgUserOrNull } from "@/lib/auth/context";
import { parseAssessmentItems } from "@/lib/assessment-form";
import { computeResult } from "@/lib/engines/scoring";
import { getCurrentResults, getSession, runAnalysis } from "@/lib/data/assessments";
import { dateStr, firstError, optStr } from "@/lib/validation";
import type { ActionState } from "@/components/forms";

/** jsonb는 키 순서를 바꾸므로 키를 정렬해 비교한다 */
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

const sessionSchema = z.object({
  session_type: z.enum(["pre", "mid", "post"], { errorMap: () => ({ message: "평가 유형을 선택하세요." }) }),
  assessed_at: dateStr("측정일"),
  location: optStr(100),
  baseline_session_id: optStr(50),
  program_id: optStr(50),
  assessor_id: optStr(50),
});

/** ASM-001~008: 평가 등록 → 자동 채점 → 분석 */
export async function createAssessmentAction(memberId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const s = sessionSchema.safeParse(Object.fromEntries(fd));
  if (!s.success) return { error: firstError(s.error) };
  if (s.data.session_type !== "pre" && !s.data.baseline_session_id) {
    return { error: "중간·사후 평가는 연결할 사전평가를 선택해야 합니다 (PRG-006)." };
  }
  const { items, errors } = parseAssessmentItems(fd);
  if (errors.length) return { error: errors.join(" / ") };

  const { data: session, error } = await ctx.supabase
    .from("assessment_sessions")
    .insert({
      organization_id: ctx.org.id,
      member_id: memberId,
      session_type: s.data.session_type,
      assessed_at: s.data.assessed_at,
      location: s.data.location ?? null,
      baseline_session_id: s.data.session_type === "pre" ? null : s.data.baseline_session_id,
      program_id: s.data.program_id ?? null,
      assessor_id: s.data.assessor_id ?? ctx.userId,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "42501") return { error: "민감정보 처리 동의가 없어 평가를 저장할 수 없습니다." };
    return { error: `평가를 저장하지 못했습니다: ${error.message}` };
  }

  const rows = items.map((it) => {
    const { value, details } = computeResult(it.code, it.status, it.raw);
    return {
      organization_id: ctx.org.id,
      session_id: session.id,
      type_code: it.code,
      status: it.status,
      value,
      details,
      protocol: it.protocol,
      created_by: ctx.userId,
    };
  });
  const { error: rErr } = await ctx.supabase.from("assessment_results").insert(rows);
  if (rErr) return { error: `측정값을 저장하지 못했습니다: ${rErr.message}` };

  await runAnalysis(ctx, session.id);
  revalidatePath(`/members/${memberId}`);
  redirect(`/assessments/${session.id}`);
}

/** ASM-010: 측정값 수정. 바뀐 항목만 새 버전으로 추가하고 이전 버전은 보존한다. */
export async function updateAssessmentAction(sessionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const session = await getSession(ctx.supabase, sessionId);
  if (!session) return { error: "평가 회차를 찾을 수 없습니다." };

  const meta = z.object({ assessed_at: dateStr("측정일"), location: optStr(100) }).safeParse(Object.fromEntries(fd));
  if (!meta.success) return { error: firstError(meta.error) };
  const reason = String(fd.get("edit_reason") ?? "").trim();
  if (!reason) return { error: "수정 사유를 입력하세요." };

  const { items, errors } = parseAssessmentItems(fd);
  if (errors.length) return { error: errors.join(" / ") };

  const current = await getCurrentResults(ctx.supabase, sessionId);
  const byCode = new Map(current.map((r) => [r.type_code, r]));

  for (const it of items) {
    const { value, details } = computeResult(it.code, it.status, it.raw);
    const prev = byCode.get(it.code);
    const { edit_reason: _r, ...prevProtocol } = (prev?.protocol ?? {}) as Record<string, unknown>;
    const changed =
      !prev ||
      prev.status !== it.status ||
      prev.value !== value ||
      stableJson(prev.details) !== stableJson(details) ||
      stableJson(prevProtocol) !== stableJson(it.protocol);
    if (!changed) continue;
    if (prev) {
      const { error } = await ctx.supabase.from("assessment_results").update({ is_current: false }).eq("id", prev.id);
      if (error) return { error: `수정하지 못했습니다: ${error.message}` };
    }
    const { error } = await ctx.supabase.from("assessment_results").insert({
      organization_id: ctx.org.id,
      session_id: sessionId,
      type_code: it.code,
      status: it.status,
      value,
      details,
      protocol: { ...it.protocol, edit_reason: reason },
      version: (prev?.version ?? 0) + 1,
      created_by: ctx.userId,
    });
    if (error) return { error: `수정하지 못했습니다: ${error.message}` };
  }

  await ctx.supabase
    .from("assessment_sessions")
    .update({ assessed_at: meta.data.assessed_at, location: meta.data.location ?? null })
    .eq("id", sessionId);

  await runAnalysis(ctx, sessionId);
  revalidatePath(`/assessments/${sessionId}`);
  redirect(`/assessments/${sessionId}`);
}

/** RPT-004: 담당자 의견 */
export async function saveCommentAction(sessionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const comment = String(fd.get("staff_comment") ?? "").slice(0, 2000);
  const { error } = await ctx.supabase.from("assessment_sessions").update({ staff_comment: comment || null }).eq("id", sessionId);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath(`/assessments/${sessionId}`);
  return { ok: "담당자 의견을 저장했습니다." };
}

export async function rerunAnalysisAction(sessionId: string, _: ActionState): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  try {
    await runAnalysis(ctx, sessionId);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/assessments/${sessionId}`);
  return { ok: "최신 건강정보와 평가 기준으로 다시 분석했습니다." };
}
