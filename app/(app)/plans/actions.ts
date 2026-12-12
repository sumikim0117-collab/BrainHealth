"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logAccess } from "@/lib/audit";
import { orgUserOrNull } from "@/lib/auth/context";
import { getCurrentAnalysis, getSession } from "@/lib/data/assessments";
import { getLatestHealth, toHealthInput } from "@/lib/data/members";
import { getPlan, loadLibrary, loadRules } from "@/lib/data/plans";
import { allowDraft } from "@/lib/env";
import { recommend } from "@/lib/engines/recommend";
import type { SafetyFlag } from "@/lib/engines/analysis";
import type { ActionState } from "@/components/forms";

/** EXR-002~005: 평가 결과 기반 추천 프로그램 초안 생성 */
export async function generatePlanAction(sessionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const opts = z
    .object({
      duration_weeks: z.coerce.number().refine((v) => [4, 8, 12].includes(v), "기간은 4·8·12주 중 선택하세요."),
      sessions_per_week: z.coerce.number().int().min(1).max(7),
      supersedes: z.string().optional(),
    })
    .safeParse(Object.fromEntries(fd));
  if (!opts.success) return { error: opts.error.issues[0].message };

  const db = ctx.supabase;
  const session = await getSession(db, sessionId);
  if (!session) return { error: "평가 회차를 찾을 수 없습니다." };
  const analysis = await getCurrentAnalysis(db, sessionId);
  if (!analysis) return { error: "분석 결과가 없습니다." };

  const [health, library, rules] = await Promise.all([getLatestHealth(db, session.member_id), loadLibrary(db), loadRules(db)]);
  const out = recommend({
    analysis: {
      function_type: analysis.function_type,
      findings: analysis.findings,
      hold_reasons: analysis.hold_reasons,
      safety_flags: analysis.safety_flags as SafetyFlag[],
    },
    health: toHealthInput(health),
    library,
    rules,
    allowDraft: allowDraft(),
  });
  if (out.status === "hold") {
    return { error: `추천을 보류했습니다. 담당자 확인이 필요합니다: ${out.reasons.join(" / ")}` };
  }

  const { data: plan, error } = await db
    .from("exercise_plans")
    .insert({
      organization_id: ctx.org.id,
      member_id: session.member_id,
      analysis_id: analysis.id,
      function_type: out.function_type,
      goal: out.goal,
      duration_weeks: opts.data.duration_weeks,
      sessions_per_week: opts.data.sessions_per_week,
      status: "draft",
      rule_version: out.rule_version,
      rationale: { rationale: out.rationale, warnings: out.warnings },
      uses_draft_content: out.uses_draft_content,
      supersedes_plan_id: opts.data.supersedes || null,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) return { error: `프로그램을 저장하지 못했습니다: ${error.message}` };

  if (out.items.length) {
    const { error: iErr } = await db.from("exercise_plan_items").insert(
      out.items.map((it) => ({
        organization_id: ctx.org.id,
        plan_id: plan.id,
        exercise_id: it.exercise_id,
        slot: it.slot,
        order_no: it.order_no,
        sets: it.sets,
        repetition: it.repetition,
        duration_min: it.duration_min,
        intensity: it.intensity,
      })),
    );
    if (iErr) return { error: `운동 구성을 저장하지 못했습니다: ${iErr.message}` };
  }
  revalidatePath("/plans");
  redirect(`/plans/${plan.id}`);
}

/** 승인된 프로그램을 수정하면 다시 승인이 필요하다 */
async function backToDraft(db: NonNullable<Awaited<ReturnType<typeof orgUserOrNull>>>["supabase"], planId: string) {
  await db.from("exercise_plans").update({ status: "draft", approved_at: null, approved_by: null }).eq("id", planId).eq("status", "approved");
}

const optInt = (max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).max(max).nullable());

/** EXR-006: 운동별 세트·반복·시간 편집 */
export async function updatePlanItemsAction(planId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const ids = fd.getAll("item_id").map(String);
  for (const itemId of ids) {
    const parsed = z
      .object({ sets: optInt(20), repetition: optInt(200), duration_min: optInt(120) })
      .safeParse({ sets: fd.get(`sets_${itemId}`), repetition: fd.get(`rep_${itemId}`), duration_min: fd.get(`dur_${itemId}`) });
    if (!parsed.success) return { error: "세트·반복·시간 값을 확인하세요." };
    const { error } = await ctx.supabase
      .from("exercise_plan_items")
      .update({
        ...parsed.data,
        intensity: String(fd.get(`int_${itemId}`) ?? "").slice(0, 100) || null,
        note: String(fd.get(`note_${itemId}`) ?? "").slice(0, 300) || null,
      })
      .eq("id", itemId)
      .eq("plan_id", planId);
    if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  }
  await ctx.supabase
    .from("exercise_plans")
    .update({ staff_note: String(fd.get("staff_note") ?? "").slice(0, 2000) || null })
    .eq("id", planId);
  await backToDraft(ctx.supabase, planId);
  revalidatePath(`/plans/${planId}`);
  return { ok: "저장했습니다. 승인된 프로그램이었다면 다시 승인해야 합니다." };
}

export async function addPlanItemAction(planId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const exerciseId = String(fd.get("exercise_id") ?? "");
  const slot = z.enum(["warmup", "main", "cooldown"]).safeParse(fd.get("slot"));
  if (!exerciseId || !slot.success) return { error: "운동과 구성 위치를 선택하세요." };
  const found = await getPlan(ctx.supabase, planId);
  if (!found) return { error: "프로그램을 찾을 수 없습니다." };
  const { data: ex } = await ctx.supabase.from("exercise_library").select("*").eq("id", exerciseId).single();
  if (!ex) return { error: "운동을 찾을 수 없습니다." };
  const order = found.items.reduce((m, i) => Math.max(m, i.order_no), 0) + 1;
  const { error } = await ctx.supabase.from("exercise_plan_items").insert({
    organization_id: ctx.org.id,
    plan_id: planId,
    exercise_id: exerciseId,
    slot: slot.data,
    order_no: order,
    sets: ex.sets,
    repetition: ex.repetition,
    duration_min: ex.duration_min,
    intensity: ex.intensity,
  });
  if (error) return { error: `추가하지 못했습니다: ${error.message}` };
  if (ex.approval_status === "draft") {
    await ctx.supabase.from("exercise_plans").update({ uses_draft_content: true }).eq("id", planId);
  }
  await backToDraft(ctx.supabase, planId);
  revalidatePath(`/plans/${planId}`);
  return { ok: "운동을 추가했습니다." };
}

export async function removePlanItemAction(planId: string, itemId: string, _: ActionState): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const { error } = await ctx.supabase.from("exercise_plan_items").delete().eq("id", itemId).eq("plan_id", planId);
  if (error) return { error: `삭제하지 못했습니다: ${error.message}` };
  await backToDraft(ctx.supabase, planId);
  revalidatePath(`/plans/${planId}`);
  return { ok: "삭제했습니다." };
}

/** EXR-007: 담당자 최종 검토·승인. 이전 프로그램을 대체하면 이전 것은 보관 처리 (PRG-008) */
export async function approvePlanAction(planId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  if (fd.get("confirm_safety") !== "on") return { error: "안전성·건강 상태 검토 확인란을 선택하세요." };
  const found = await getPlan(ctx.supabase, planId);
  if (!found) return { error: "프로그램을 찾을 수 없습니다." };
  if (!found.items.length) return { error: "운동이 하나도 없는 프로그램은 승인할 수 없습니다." };
  if (found.plan.uses_draft_content && !allowDraft()) {
    return { error: "전문가 미승인 콘텐츠·규칙이 포함되어 운영 환경에서 승인할 수 없습니다." };
  }
  const health = await getLatestHealth(ctx.supabase, found.plan.member_id);
  if (health?.requires_medical_review) {
    return { error: "회원이 '의료진 확인 필요' 상태입니다. 건강정보를 확인·갱신한 뒤 승인하세요." };
  }

  const { error } = await ctx.supabase
    .from("exercise_plans")
    .update({ status: "approved", approved_by: ctx.userId, approved_at: new Date().toISOString() })
    .eq("id", planId);
  if (error) return { error: `승인하지 못했습니다: ${error.message}` };
  if (found.plan.supersedes_plan_id) {
    await ctx.supabase.from("exercise_plans").update({ status: "archived" }).eq("id", found.plan.supersedes_plan_id);
  }
  await logAccess(ctx.supabase, "approve", "exercise_plans", planId);
  revalidatePath(`/plans/${planId}`);
  return { ok: "프로그램을 승인했습니다." };
}
