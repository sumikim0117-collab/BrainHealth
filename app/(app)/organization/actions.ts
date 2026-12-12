"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { firstError, optStr } from "@/lib/validation";
import type { ActionState } from "@/components/forms";

async function orgAdmin() {
  const ctx = await getContext();
  if (ctx.role !== "org_admin" || !ctx.org || ctx.org.status !== "approved") return null;
  return ctx as typeof ctx & { org: NonNullable<typeof ctx.org> };
}

/** ORG-006 */
export async function updateOrgAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgAdmin();
  if (!ctx) return { error: "기관 관리자만 수정할 수 있습니다." };
  const p = z
    .object({
      name: z.string().trim().min(2, "기관명을 입력하세요.").max(200),
      org_type: z.enum(["senior_welfare", "public_health", "day_care", "health_promotion", "other"]),
      address: optStr(300),
      phone: optStr(50),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { error } = await ctx.supabase
    .from("organizations")
    .update({ ...p.data, address: p.data.address ?? null, phone: p.data.phone ?? null })
    .eq("id", ctx.org.id);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath("/organization");
  return { ok: "기관 정보를 저장했습니다." };
}

/** RPT-007: 결과지에 쓸 기관 로고 (PNG, 1MB 이하) */
export async function uploadLogoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgAdmin();
  if (!ctx) return { error: "기관 관리자만 변경할 수 있습니다." };
  const file = fd.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "파일을 선택하세요." };
  if (file.size > 1024 * 1024) return { error: "1MB 이하 파일만 올릴 수 있습니다." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!isPng) return { error: "PNG 이미지만 올릴 수 있습니다." };
  const path = `${ctx.org.id}/logo.png`;
  const { error } = await ctx.supabase.storage.from("org-assets").upload(path, bytes, { contentType: "image/png", upsert: true });
  if (error) return { error: `업로드하지 못했습니다: ${error.message}` };
  await ctx.supabase.from("organizations").update({ logo_path: path }).eq("id", ctx.org.id);
  revalidatePath("/organization");
  return { ok: "로고를 저장했습니다." };
}

const staffSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요.").max(100),
  email: z.string().email("이메일 형식이 올바르지 않습니다."),
  role: z.enum(["org_admin", "staff"]),
  password: z
    .string()
    .min(10, "초기 비밀번호는 10자 이상이어야 합니다.")
    .regex(/[A-Za-z]/, "비밀번호에 영문자를 포함하세요.")
    .regex(/[0-9]/, "비밀번호에 숫자를 포함하세요."),
});

/**
 * ORG-004: 담당자 계정 생성.
 * Auth 사용자 생성에는 service_role 키가 필요하다 (이 파일이 허용된 유일한 사용처).
 * 소속 기관은 요청자의 기관으로 서버에서 고정한다.
 */
export async function createStaffAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgAdmin();
  if (!ctx) return { error: "기관 관리자만 담당자를 등록할 수 있습니다." };
  const p = staffSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email: p.data.email,
    password: p.data.password,
    email_confirm: true,
  });
  if (error || !created.user) return { error: `계정을 만들지 못했습니다: ${error?.message ?? "알 수 없는 오류"}` };

  const { error: uErr } = await admin.from("users").insert({
    id: created.user.id,
    organization_id: ctx.org.id,
    role: p.data.role,
    name: p.data.name,
    email: p.data.email,
  });
  if (uErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: `계정 정보를 저장하지 못했습니다: ${uErr.message}` };
  }
  revalidatePath("/organization");
  return { ok: `${p.data.name} 계정을 만들었습니다. 초기 비밀번호를 안전하게 전달하고 첫 로그인 후 변경하도록 안내하세요.` };
}

/** ORG-005: 권한·활성 상태 변경 */
export async function updateStaffAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgAdmin();
  if (!ctx) return { error: "기관 관리자만 변경할 수 있습니다." };
  const role = z.enum(["org_admin", "staff"]).safeParse(fd.get("role"));
  if (!role.success) return { error: "권한을 선택하세요." };
  const active = fd.get("active") === "on";
  if (userId === ctx.userId && (!active || role.data !== "org_admin")) {
    return { error: "본인 계정의 관리자 권한이나 활성 상태는 바꿀 수 없습니다." };
  }
  const { error } = await ctx.supabase.from("users").update({ role: role.data, active }).eq("id", userId);
  if (error) return { error: `변경하지 못했습니다: ${error.message}` };
  revalidatePath("/organization");
  return { ok: "변경했습니다." };
}
