import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "system_admin" | "org_admin" | "staff";

export interface OrgInfo {
  id: string;
  name: string;
  org_type: string;
  address: string | null;
  phone: string | null;
  status: "pending" | "approved" | "rejected" | "suspended";
  logo_path: string | null;
}

export interface AppContext {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  email: string;
  name: string;
  role: Role | null;
  org: OrgInfo | null;
}

/** 로그인 사용자와 소속 기관. 요청 단위로 캐시한다. */
export const getContext = cache(async (): Promise<AppContext> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("role, name, email, active, organization_id")
    .eq("id", user.id)
    .maybeSingle();

  let org: OrgInfo | null = null;
  if (profile?.organization_id) {
    const { data } = await supabase
      .from("organizations")
      .select("id, name, org_type, address, phone, status, logo_path")
      .eq("id", profile.organization_id)
      .maybeSingle();
    org = (data as OrgInfo) ?? null;
  }

  return {
    supabase,
    userId: user.id,
    email: user.email ?? "",
    name: profile?.name ?? user.email ?? "",
    role: profile?.active ? (profile.role as Role) : null,
    org,
  };
});

/** 승인된 기관의 기관 관리자·담당자만 */
export async function requireOrgUser(): Promise<AppContext & { org: OrgInfo; role: "org_admin" | "staff" }> {
  const ctx = await getContext();
  if (ctx.role === "system_admin") redirect("/admin/organizations");
  if (!ctx.role || !ctx.org || ctx.org.status !== "approved") redirect("/pending");
  return ctx as AppContext & { org: OrgInfo; role: "org_admin" | "staff" };
}

export async function requireOrgAdmin() {
  const ctx = await requireOrgUser();
  if (ctx.role !== "org_admin") redirect("/");
  return ctx;
}

export async function requireSystemAdmin() {
  const ctx = await getContext();
  if (ctx.role !== "system_admin") redirect("/");
  return ctx;
}

/** 서버 액션용: redirect 대신 오류 메시지를 돌려줄 때 사용 */
export async function orgUserOrNull() {
  const ctx = await getContext();
  if (ctx.role !== "org_admin" && ctx.role !== "staff") return null;
  if (!ctx.org || ctx.org.status !== "approved") return null;
  return ctx as AppContext & { org: OrgInfo; role: "org_admin" | "staff" };
}
