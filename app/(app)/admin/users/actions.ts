"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth/context";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/components/forms";

/**
 * 계정·소속 관리 (시스템 관리자 전용)
 * - 소속 배정·권한 변경·해제와 계정 활성화는 사용자 세션으로 처리한다 (RLS: 시스템 관리자만 허용)
 * - 비밀번호 초기화는 Auth 관리 API가 필요해 service_role 키를 쓴다
 */
async function sysAdmin() {
  const ctx = await getContext();
  return ctx.role === "system_admin" ? ctx : null;
}

const DENIED = { error: "시스템 관리자만 처리할 수 있습니다." };
const uuid = z.string().uuid();
const roleSchema = z.enum(["org_admin", "staff"], { errorMap: () => ({ message: "권한을 선택하세요." }) });

/** 기관 배정 (이미 있던 소속이면 다시 활성화하고 권한을 바꾼다) */
export async function assignOrgAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return DENIED;
  const p = z.object({ organization_id: uuid, role: roleSchema }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].path[0] === "organization_id" ? "기관을 선택하세요." : p.error.issues[0].message };

  const { data: target } = await ctx.supabase.from("users").select("role").eq("id", userId).maybeSingle();
  if (!target) return { error: "계정을 찾을 수 없습니다." };
  if (target.role === "system_admin") return { error: "시스템 관리자는 기관에 배정할 수 없습니다." };

  const { error } = await ctx.supabase
    .from("memberships")
    .upsert({ user_id: userId, organization_id: p.data.organization_id, role: p.data.role, active: true }, { onConflict: "user_id,organization_id" });
  if (error) return { error: `배정하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/users");
  return { ok: "기관을 배정했습니다." };
}

/** 소속 권한·활성 변경 */
export async function updateMembershipAction(membershipId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return DENIED;
  const role = roleSchema.safeParse(fd.get("role"));
  if (!role.success) return { error: role.error.issues[0].message };
  const active = fd.get("active") === "on";
  const { error } = await ctx.supabase.from("memberships").update({ role: role.data, active }).eq("id", membershipId);
  if (error) return { error: `변경하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/users");
  return { ok: "변경했습니다." };
}

/** 소속 해제 */
export async function removeMembershipAction(membershipId: string, _: ActionState): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return DENIED;
  const { error } = await ctx.supabase.from("memberships").delete().eq("id", membershipId);
  if (error) return { error: `해제하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/users");
  return { ok: "소속을 해제했습니다." };
}

/** 계정 활성·비활성 (비활성 계정은 로그인해도 기능을 쓸 수 없다) */
export async function setAccountActiveAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return DENIED;
  if (userId === ctx.userId) return { error: "본인 계정은 비활성화할 수 없습니다." };
  const active = fd.get("active") === "true";
  const { error } = await ctx.supabase.from("users").update({ active }).eq("id", userId);
  if (error) return { error: `변경하지 못했습니다: ${error.message}` };
  revalidatePath("/admin/users");
  return { ok: active ? "계정을 활성화했습니다." : "계정을 비활성화했습니다." };
}

const passwordSchema = z
  .string()
  .min(10, "비밀번호는 10자 이상이어야 합니다.")
  .max(72, "비밀번호는 72자 이하여야 합니다.")
  .regex(/[A-Za-z]/, "비밀번호에 영문자를 포함하세요.")
  .regex(/[0-9]/, "비밀번호에 숫자를 포함하세요.");

/** 헷갈리는 글자(0/O, 1/l/I)를 뺀 임시 비밀번호 12자 (영문·숫자 포함) */
function tempPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  for (;;) {
    const pw = Array.from({ length: 12 }, () => all[randomInt(all.length)]).join("");
    if (/[A-Za-z]/.test(pw) && /[0-9]/.test(pw)) return pw;
  }
}

/**
 * 비밀번호 초기화. 새 비밀번호를 입력하지 않으면 임시 비밀번호를 만들어 한 번만 보여 준다.
 * 이메일로 가입한 계정에만 쓴다 (카카오 계정은 비밀번호가 없다).
 */
export async function resetPasswordAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await sysAdmin();
  if (!ctx) return DENIED;
  const input = String(fd.get("password") ?? "").trim();
  let password = input;
  if (input) {
    const p = passwordSchema.safeParse(input);
    if (!p.success) return { error: p.error.issues[0].message };
  } else {
    password = tempPassword();
  }

  const { data: target } = await ctx.supabase.from("users").select("name, email").eq("id", userId).maybeSingle();
  if (!target) return { error: "계정을 찾을 수 없습니다." };
  if (!target.email) return { error: "이메일이 없는 계정(카카오 가입)은 비밀번호로 로그인하지 않습니다." };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) return { error: `초기화하지 못했습니다: ${error.message}` };
  await admin.from("audit_logs").insert({
    organization_id: null,
    actor_id: ctx.userId,
    action: "update",
    table_name: "auth.users",
    record_id: userId,
    detail: { event: "password_reset", generated: !input },
  });
  revalidatePath("/admin/users");
  return input
    ? { ok: `${target.name}님의 비밀번호를 변경했습니다. 본인에게 안전하게 전달하세요.` }
    : { ok: `${target.name}님의 임시 비밀번호: ${password}  (이 화면을 벗어나면 다시 볼 수 없습니다. 본인에게 안전하게 전달하세요.)` };
}
