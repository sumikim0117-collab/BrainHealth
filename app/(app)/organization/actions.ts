"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth/context";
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
  if (!ctx) return { error: "기관관리자만 수정할 수 있습니다." };
  const p = z
    .object({
      name: z.string().trim().min(2, "기관명을 입력하세요.").max(200),
      org_type: z.enum(["senior_welfare", "public_health", "day_care", "health_promotion", "other"]),
      contact_name: optStr(100),
      address: optStr(300),
      phone: optStr(50),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { error } = await ctx.supabase
    .from("organizations")
    .update({ ...p.data, contact_name: p.data.contact_name ?? null, address: p.data.address ?? null, phone: p.data.phone ?? null })
    .eq("id", ctx.org.id);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  revalidatePath("/organization");
  return { ok: "기관 정보를 저장했습니다." };
}

/** RPT-007: 결과지에 쓸 기관 로고 (PNG, 1MB 이하) */
export async function uploadLogoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await orgAdmin();
  if (!ctx) return { error: "기관관리자만 변경할 수 있습니다." };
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
