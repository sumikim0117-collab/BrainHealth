"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { orgUserOrNull } from "@/lib/auth/context";
import { checkbox, dateStr, firstError, nullIfUndef, optNum, optStr } from "@/lib/validation";
import type { ActionState } from "@/components/forms";
import { RESTRICTION_TAG_LABELS } from "@/lib/engines/recommend";

const memberSchema = z.object({
  member_no: z.string().trim().min(1, "회원번호를 입력하세요.").max(30),
  name: z.string().trim().min(1, "이름을 입력하세요.").max(50),
  birth_date: dateStr("생년월일"),
  sex: z.enum(["M", "F"], { errorMap: () => ({ message: "성별을 선택하세요." }) }),
  height_cm: optNum(100, 220, "신장"),
  weight_kg: optNum(25, 200, "체중"),
  education_years: optNum(0, 30, "교육연수"),
  subjective_cognitive_complaint: z.enum(["yes", "no", ""]).optional(),
  registered_at: dateStr("등록일"),
  program_label: optStr(100),
  staff_id: optStr(50),
});

function memberPayload(d: z.infer<typeof memberSchema>) {
  return {
    member_no: d.member_no,
    name: d.name,
    birth_date: d.birth_date,
    sex: d.sex,
    height_cm: nullIfUndef(d.height_cm),
    weight_kg: nullIfUndef(d.weight_kg),
    education_years: nullIfUndef(d.education_years),
    subjective_cognitive_complaint:
      d.subjective_cognitive_complaint === "yes" ? true : d.subjective_cognitive_complaint === "no" ? false : null,
    registered_at: d.registered_at,
    program_label: nullIfUndef(d.program_label),
    staff_id: nullIfUndef(d.staff_id),
  };
}

const healthSchema = z.object({
  conditions: optStr(1000),
  medications: optStr(1000),
  pain: optStr(500),
  surgery_history: optStr(1000),
  fall_history: z.enum(["yes", "no", ""]).optional(),
  fall_count_12m: optNum(0, 50, "최근 12개월 낙상 횟수"),
  assistive_device: z.enum(["none", "cane", "walker", "wheelchair", "other"]).optional(),
  exercise_restrictions: optStr(1000),
  requires_medical_review: checkbox,
  activity_level: z.enum(["low", "moderate", "high", ""]).optional(),
  exercise_experience: optStr(500),
});

function healthPayload(fd: FormData) {
  const parsed = healthSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) } as const;
  const d = parsed.data;
  const tags = fd.getAll("restriction_tags").map(String).filter((t) => t in RESTRICTION_TAG_LABELS);
  return {
    data: {
      conditions: nullIfUndef(d.conditions),
      medications: nullIfUndef(d.medications),
      pain: nullIfUndef(d.pain),
      surgery_history: nullIfUndef(d.surgery_history),
      fall_history: d.fall_history === "yes" ? true : d.fall_history === "no" ? false : null,
      fall_count_12m: nullIfUndef(d.fall_count_12m),
      assistive_device: d.assistive_device ?? "none",
      exercise_restrictions: nullIfUndef(d.exercise_restrictions),
      restriction_tags: tags,
      requires_medical_review: d.requires_medical_review,
      activity_level: d.activity_level || null,
      exercise_experience: nullIfUndef(d.exercise_experience),
    },
  } as const;
}

/** MEM-001, MEM-007: 회원 등록 + 동의 기록 + (민감정보 동의 시) 건강정보 */
export async function createMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const parsed = memberSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };

  const personal = fd.get("consent_personal") === "on";
  const sensitive = fd.get("consent_sensitive") === "on";
  const method = (fd.get("consent_method") as string) || "paper";
  if (!personal) return { error: "개인정보 수집·이용 동의 없이 회원을 등록할 수 없습니다." };

  const health = sensitive ? healthPayload(fd) : null;
  if (health && "error" in health) return { error: health.error };

  const { data: member, error } = await ctx.supabase
    .from("members")
    .insert({ ...memberPayload(parsed.data), organization_id: ctx.org.id, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { error: "같은 회원번호가 이미 있습니다." };
    return { error: `회원을 등록하지 못했습니다: ${error.message}` };
  }

  const consentRows = [
    { consent_type: "personal", granted: personal },
    { consent_type: "sensitive", granted: sensitive },
  ].map((c) => ({ ...c, organization_id: ctx.org.id, member_id: member.id, method, recorded_by: ctx.userId }));
  const { error: cErr } = await ctx.supabase.from("consents").insert(consentRows);
  if (cErr) return { error: `동의 정보를 저장하지 못했습니다: ${cErr.message}` };

  if (health && "data" in health) {
    const { error: hErr } = await ctx.supabase
      .from("health_profiles")
      .insert({ ...health.data, organization_id: ctx.org.id, member_id: member.id, created_by: ctx.userId });
    if (hErr) return { error: `건강정보를 저장하지 못했습니다: ${hErr.message}` };
  }

  revalidatePath("/members");
  redirect(`/members/${member.id}`);
}

/** MEM-005, MEM-006 */
export async function updateMemberAction(memberId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const parsed = memberSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const status = z.enum(["active", "dormant", "ended"]).safeParse(fd.get("status"));
  if (!status.success) return { error: "회원 상태를 선택하세요." };

  const { error } = await ctx.supabase
    .from("members")
    .update({ ...memberPayload(parsed.data), status: status.data })
    .eq("id", memberId);
  if (error) {
    if (error.code === "23505") return { error: "같은 회원번호가 이미 있습니다." };
    return { error: `수정하지 못했습니다: ${error.message}` };
  }
  revalidatePath(`/members/${memberId}`);
  redirect(`/members/${memberId}`);
}

/** 건강정보 갱신: 새 행 추가 (이력 보존) */
export async function saveHealthAction(memberId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const health = healthPayload(fd);
  if ("error" in health) return { error: health.error };
  const { error } = await ctx.supabase
    .from("health_profiles")
    .insert({ ...health.data, organization_id: ctx.org.id, member_id: memberId, created_by: ctx.userId });
  if (error) {
    if (error.code === "42501") return { error: "민감정보 처리 동의가 없어 건강정보를 저장할 수 없습니다." };
    return { error: `저장하지 못했습니다: ${error.message}` };
  }
  revalidatePath(`/members/${memberId}`);
  redirect(`/members/${memberId}`);
}

/** MEM-007: 동의·철회 기록 */
export async function recordConsentAction(memberId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const type = z.enum(["personal", "sensitive"]).safeParse(fd.get("consent_type"));
  const granted = fd.get("granted") === "true";
  const method = z.enum(["paper", "tablet", "guardian"]).catch("paper").parse(fd.get("method"));
  if (!type.success) return { error: "동의 유형이 올바르지 않습니다." };
  const { error } = await ctx.supabase.from("consents").insert({
    organization_id: ctx.org.id,
    member_id: memberId,
    consent_type: type.data,
    granted,
    method,
    note: (fd.get("note") as string) || null,
    recorded_by: ctx.userId,
  });
  if (error) return { error: `기록하지 못했습니다: ${error.message}` };
  revalidatePath(`/members/${memberId}`);
  return { ok: granted ? "동의를 기록했습니다." : "철회를 기록했습니다. 이후 건강정보·평가 입력이 차단됩니다." };
}
