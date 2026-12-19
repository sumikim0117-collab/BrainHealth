"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth/context";
import { METRICS } from "@/lib/engines/metrics";
import { RESTRICTION_TAG_LABELS, SUBCATEGORY_LABELS } from "@/lib/engines/recommend";
import { firstError, nullIfUndef, optNum, optStr } from "@/lib/validation";
import type { ActionState } from "@/components/forms";

async function sysAdmin() {
  const ctx = await getContext();
  return ctx.role === "system_admin" ? ctx : null;
}

/** ORG-002: 기관 승인·반려·이용 중지 */
export async function setOrgStatusAction(orgId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 처리할 수 있습니다." };
  const status = z.enum(["approved", "rejected", "suspended", "pending"]).safeParse(fd.get("status"));
  if (!status.success) return { error: "상태가 올바르지 않습니다." };
  const { error } = await ctx.supabase
    .from("organizations")
    .update({
      status: status.data,
      approved_at: status.data === "approved" ? new Date().toISOString() : null,
      approved_by: status.data === "approved" ? ctx.userId : null,
    })
    .eq("id", orgId);
  if (error) return { error: `처리하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/organizations");
  return { ok: "기관 상태를 변경했습니다." };
}

const orgSchema = z.object({
  name: z.string().trim().min(2, "기관명을 입력하세요.").max(200),
  org_type: z.enum(["senior_welfare", "public_health", "day_care", "health_promotion", "other"], { errorMap: () => ({ message: "기관 유형을 선택하세요." }) }),
  contact_name: optStr(100),
  address: optStr(300),
  phone: optStr(50),
});

/** 시스템 관리자가 기관을 직접 등록한다 (강사 배정용, 바로 '승인' 상태) */
export async function createOrgAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 처리할 수 있습니다." };
  const p = orgSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { error } = await ctx.supabase.from("organizations").insert({
    ...p.data,
    contact_name: p.data.contact_name ?? null,
    address: p.data.address ?? null,
    phone: p.data.phone ?? null,
    status: "approved",
    approved_at: new Date().toISOString(),
    approved_by: ctx.userId,
  });
  if (error) return { error: `등록하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/organizations");
  revalidatePath("/admin/users");
  return { ok: `${p.data.name}을(를) 등록했습니다. 계정·소속 관리에서 담당강사를 배정하세요.` };
}

/** 기관 정보 수정 (이름·유형·주소·연락처) */
export async function updateOrgInfoAction(orgId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 처리할 수 있습니다." };
  const p = orgSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { error } = await ctx.supabase
    .from("organizations")
    .update({ ...p.data, contact_name: p.data.contact_name ?? null, address: p.data.address ?? null, phone: p.data.phone ?? null })
    .eq("id", orgId);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/organizations");
  revalidatePath("/admin/users");
  return { ok: "기관 정보를 저장했습니다." };
}

/** 기관 삭제: 소속은 함께 해제하고, 회원 등 기관 데이터가 있으면 거부한다 (DB 함수) */
export async function deleteOrgAction(orgId: string, _: ActionState): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 처리할 수 있습니다." };
  const { error } = await ctx.supabase.rpc("delete_organization", { p_org: orgId });
  if (error) return { error: error.message };
  revalidatePath("/admin/organizations");
  revalidatePath("/admin/users");
  return { ok: "기관을 삭제했습니다." };
}

const approval = z.enum(["draft", "approved", "retired"]);

const standardSchema = z.object({
  metric_code: z.enum(Object.keys(METRICS) as [string, ...string[]]),
  reference_version: z.string().trim().min(1, "기준 버전을 입력하세요.").max(50),
  label: z.string().trim().min(1, "기준명을 입력하세요.").max(200),
  age_min: optNum(0, 120, "최소 연령"),
  age_max: optNum(0, 120, "최대 연령"),
  sex: z.enum(["M", "F", ""]).optional(),
  education_min: optNum(0, 30, "최소 교육연수"),
  education_max: optNum(0, 30, "최대 교육연수"),
  cutoff_value: optNum(-1000, 10000, "기준값"),
  comparison: z.enum(["lt", "le", "gt", "ge", ""]).optional(),
  direction: z.coerce.number().refine((v) => v === 1 || v === -1, "방향을 선택하세요."),
  reference_type: z.enum(["screening", "norm", "change"]),
  mdc: optNum(0, 10000, "MDC"),
  mcid: optNum(0, 10000, "MCID"),
  source: optStr(500),
  validation_status: approval,
  note: optStr(1000),
});

/** 평가 기준 DB (명세서 4.1) 등록·수정. 버전·출처·검토 상태를 함께 관리한다. */
export async function saveStandardAction(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 수정할 수 있습니다." };
  const p = standardSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  if (d.reference_type !== "change" && (d.cutoff_value === undefined || !d.comparison)) {
    return { error: "선별·규준 기준은 기준값과 비교 조건이 필요합니다." };
  }
  if (d.validation_status === "approved" && !d.source) return { error: "승인하려면 출처를 입력해야 합니다." };
  const row = {
    ...d,
    age_min: nullIfUndef(d.age_min),
    age_max: nullIfUndef(d.age_max),
    sex: d.sex || null,
    education_min: nullIfUndef(d.education_min),
    education_max: nullIfUndef(d.education_max),
    cutoff_value: nullIfUndef(d.cutoff_value),
    comparison: d.comparison || null,
    mdc: nullIfUndef(d.mdc),
    mcid: nullIfUndef(d.mcid),
    source: nullIfUndef(d.source),
    note: nullIfUndef(d.note),
  };
  const { error } = id
    ? await ctx.supabase.from("reference_standards").update(row).eq("id", id)
    : await ctx.supabase.from("reference_standards").insert(row);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/standards");
  return { ok: "저장했습니다. 기존 분석 결과에는 당시 기준이 그대로 남고, 다시 분석하면 새 기준이 적용됩니다." };
}

const exerciseSchema = z.object({
  exercise_code: z.string().trim().min(1, "운동 코드를 입력하세요.").max(30),
  name: z.string().trim().min(1, "운동명을 입력하세요.").max(100),
  category: z.enum(["BRAIN", "MUSCLE", "DUAL", "COMMON"]),
  subcategory: z.enum(Object.keys(SUBCATEGORY_LABELS) as [string, ...string[]]),
  target_function: optStr(200),
  difficulty_level: z.coerce.number().int().min(1).max(3),
  position: z.enum(["seated", "standing", "floor", "walking"]),
  movement_type: optStr(100),
  cognitive_task: optStr(200),
  equipment: optStr(200),
  duration_min: optNum(0, 120, "운동시간"),
  repetition: optNum(0, 500, "반복 횟수"),
  sets: optNum(0, 20, "세트"),
  intensity: optStr(100),
  rest_time_sec: optNum(0, 600, "휴식시간"),
  safety_condition: optStr(500),
  progression: optStr(300),
  regression: optStr(300),
  media_url: z.preprocess((v) => (v === "" ? undefined : v), z.string().url("사진·영상 경로는 https URL이어야 합니다.").startsWith("https://", "https URL만 허용합니다.").optional()),
  description: optStr(1000),
  evidence_source: optStr(500),
  approval_status: approval,
});

/** EXR-001: 운동 콘텐츠 등록·수정 */
export async function saveExerciseAction(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 수정할 수 있습니다." };
  const p = exerciseSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  const tags = fd.getAll("contraindication_tags").map(String).filter((t) => t in RESTRICTION_TAG_LABELS);
  const mapping = fd.getAll("assessment_mapping").map(String).filter((t) => t in METRICS);
  const row: Record<string, unknown> = { contraindication_tags: tags, assessment_mapping: mapping };
  for (const [k, v] of Object.entries(d)) row[k] = v === undefined ? null : v;
  const { error } = id
    ? await ctx.supabase.from("exercise_library").update(row).eq("id", id)
    : await ctx.supabase.from("exercise_library").insert(row);
  if (error) {
    if (error.code === "23505") return { error: "같은 운동 코드가 이미 있습니다." };
    return { error: `저장하지 못했습니다: ${error.message}` };
  }
  revalidatePath("/admin/exercises");
  return { ok: "저장했습니다." };
}

const slotsSchema = z
  .array(
    z.object({
      slot: z.enum(["warmup", "main", "cooldown"]),
      subcategory: z.enum(Object.keys(SUBCATEGORY_LABELS) as [string, ...string[]]),
      count: z.number().int().min(1).max(5),
      max_difficulty: z.number().int().min(1).max(3).optional(),
    }),
  )
  .min(1);

/** 추천 규칙 관리 (명세서 5장 시스템 설정) */
export async function saveRuleAction(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return { error: "시스템 관리자만 수정할 수 있습니다." };
  const p = z
    .object({
      rule_version: z.string().trim().min(1).max(50),
      rule_kind: z.enum(["type_template", "finding_addon"]),
      condition_key: z.string().trim().min(1).max(30),
      goal: z.string().trim().min(1, "목표를 입력하세요.").max(200),
      priority: z.coerce.number().int().min(0).max(1000),
      approval_status: approval,
      note: optStr(500),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  if (p.data.rule_kind === "type_template" && !["A", "B", "C", "D"].includes(p.data.condition_key)) {
    return { error: "프로그램 구성 규칙의 조건은 A·B·C·D 중 하나여야 합니다." };
  }
  if (p.data.rule_kind === "finding_addon" && !(p.data.condition_key in METRICS)) {
    return { error: `추가 규칙의 조건은 지표 코드여야 합니다: ${Object.keys(METRICS).join(", ")}` };
  }
  let slots: unknown;
  try {
    slots = JSON.parse(String(fd.get("slots") ?? ""));
  } catch {
    return { error: "구성(slots)이 올바른 JSON이 아닙니다." };
  }
  const s = slotsSchema.safeParse(slots);
  if (!s.success) return { error: `구성(slots) 형식 오류: ${firstError(s.error)}` };
  const row = { ...p.data, note: p.data.note ?? null, slots: s.data };
  const { error } = id
    ? await ctx.supabase.from("recommendation_rules").update(row).eq("id", id)
    : await ctx.supabase.from("recommendation_rules").insert(row);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/rules");
  return { ok: "저장했습니다." };
}
