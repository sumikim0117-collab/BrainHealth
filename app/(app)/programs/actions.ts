"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { orgUserOrNull } from "@/lib/auth/context";
import { dateStr, firstError, optNum, optStr, nullIfUndef } from "@/lib/validation";
import type { ActionState } from "@/components/forms";

/** PRG-001 */
export async function createProgramAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const p = z
    .object({
      name: z.string().trim().min(1, "프로그램명을 입력하세요.").max(100),
      description: optStr(500),
      start_date: dateStr("시작일"),
      end_date: dateStr("종료일"),
      staff_id: optStr(50),
    })
    .refine((v) => v.end_date >= v.start_date, { message: "종료일은 시작일 이후여야 합니다." })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { data, error } = await ctx.supabase
    .from("programs")
    .insert({ ...p.data, description: p.data.description ?? null, staff_id: p.data.staff_id ?? ctx.userId, organization_id: ctx.org.id, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) return { error: `등록하지 못했습니다: ${error.message}` };
  revalidatePath("/programs");
  redirect(`/programs/${data.id}`);
}

/** PRG-002 */
export async function addProgramMembersAction(programId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const ids = fd.getAll("member_id").map(String).filter(Boolean);
  if (!ids.length) return { error: "배정할 회원을 선택하세요." };
  const { error } = await ctx.supabase.from("program_members").upsert(
    ids.map((member_id) => ({ organization_id: ctx.org.id, program_id: programId, member_id })),
    { onConflict: "program_id,member_id", ignoreDuplicates: true },
  );
  if (error) return { error: `배정하지 못했습니다: ${error.message}` };
  revalidatePath(`/programs/${programId}`);
  return { ok: `${ids.length}명을 배정했습니다.` };
}

/** PRG-003: 중도탈락·수료 */
export async function updateParticipantAction(programId: string, pmId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const status = z.enum(["active", "dropped", "completed"]).safeParse(fd.get("status"));
  if (!status.success) return { error: "상태를 선택하세요." };
  const { error } = await ctx.supabase
    .from("program_members")
    .update({
      status: status.data,
      dropped_at: status.data === "dropped" ? new Date().toISOString().slice(0, 10) : null,
      drop_reason: status.data === "dropped" ? String(fd.get("drop_reason") ?? "").slice(0, 200) || null : null,
    })
    .eq("id", pmId)
    .eq("program_id", programId);
  if (error) return { error: `변경하지 못했습니다: ${error.message}` };
  revalidatePath(`/programs/${programId}`);
  return { ok: "참여 상태를 변경했습니다." };
}

/** PRG-003: 회차별 출석 일괄 저장 */
export async function saveAttendanceAction(programId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const date = dateStr("출석일").safeParse(fd.get("session_date"));
  if (!date.success) return { error: firstError(date.error) };
  const rows: { organization_id: string; program_id: string; program_member_id: string; session_date: string; status: string; recorded_by: string }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("att_")) continue;
    const status = String(v);
    if (!["present", "absent", "excused"].includes(status)) continue;
    rows.push({
      organization_id: ctx.org.id,
      program_id: programId,
      program_member_id: k.slice(4),
      session_date: date.data,
      status,
      recorded_by: ctx.userId,
    });
  }
  if (!rows.length) return { error: "출석 상태를 하나 이상 선택하세요." };
  const { error } = await ctx.supabase.from("attendance").upsert(rows, { onConflict: "program_member_id,session_date" });
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath(`/programs/${programId}`);
  return { ok: `${date.data} 출석 ${rows.length}명을 저장했습니다.` };
}

/** PRG-004, PRG-005: 운동 수행·반응 기록 */
export async function addExerciseLogAction(programId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgUserOrNull();
  if (!ctx) return { error: "권한이 없습니다." };
  const p = z
    .object({
      member_id: z.string().min(1, "회원을 선택하세요."),
      exercise_id: optStr(50),
      log_date: dateStr("수행일"),
      performed: z.enum(["yes", "no"]),
      duration_min: optNum(0, 300, "운동시간"),
      repetitions: optNum(0, 1000, "반복 횟수"),
      sets: optNum(0, 50, "세트"),
      rpe: optNum(0, 10, "자각운동강도"),
      difficulty: z.enum(["easy", "ok", "hard", ""]).optional(),
      pain: optNum(0, 10, "통증"),
      note: optStr(300),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  const { data: plan } = await ctx.supabase
    .from("exercise_plans")
    .select("id")
    .eq("member_id", d.member_id)
    .eq("status", "approved")
    .order("approved_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await ctx.supabase.from("exercise_logs").insert({
    organization_id: ctx.org.id,
    member_id: d.member_id,
    program_id: programId,
    plan_id: plan?.id ?? null,
    exercise_id: nullIfUndef(d.exercise_id),
    log_date: d.log_date,
    performed: d.performed === "yes",
    duration_min: nullIfUndef(d.duration_min),
    repetitions: nullIfUndef(d.repetitions),
    sets: nullIfUndef(d.sets),
    rpe: nullIfUndef(d.rpe),
    difficulty: d.difficulty || null,
    pain: nullIfUndef(d.pain),
    note: nullIfUndef(d.note),
    recorded_by: ctx.userId,
  });
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath(`/programs/${programId}`);
  const warn = (d.pain ?? 0) >= 5 ? " 통증 5 이상이 기록되었습니다. 운동계획 조정을 검토하세요." : "";
  return { ok: `운동 수행 기록을 저장했습니다.${warn}` };
}
