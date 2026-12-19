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

/** 활성 소속 기관 (강사는 여러 기관에 소속될 수 있다) */
export interface Membership {
  organization_id: string;
  role: "org_admin" | "staff";
  org_name: string;
  org_status: OrgInfo["status"];
}

export interface AppContext {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  email: string;
  name: string;
  /** 시스템 관리자이거나, 현재 작업 기관에서의 권한. 소속이 없거나 계정이 비활성이면 null */
  role: Role | null;
  /** 현재 작업 기관 (users.organization_id) */
  org: OrgInfo | null;
  memberships: Membership[];
  /** 계정 자체가 비활성화되었는지 */
  inactive: boolean;
}

/** 로그인 사용자와 소속 기관. 요청 단위로 캐시한다. */
export const getContext = cache(async (): Promise<AppContext> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: mems }] = await Promise.all([
    supabase.from("users").select("role, name, email, active, organization_id").eq("id", user.id).maybeSingle(),
    supabase.from("memberships").select("organization_id, role, organizations(name, status)").eq("user_id", user.id).eq("active", true),
  ]);

  const memberships: Membership[] = ((mems ?? []) as unknown as { organization_id: string; role: Membership["role"]; organizations: { name: string; status: OrgInfo["status"] } | null }[])
    .map((m) => ({ organization_id: m.organization_id, role: m.role, org_name: m.organizations?.name ?? "", org_status: m.organizations?.status ?? "pending" }))
    .sort((a, b) => a.org_name.localeCompare(b.org_name, "ko"));

  let org: OrgInfo | null = null;
  if (profile?.organization_id) {
    const { data } = await supabase
      .from("organizations")
      .select("id, name, org_type, address, phone, status, logo_path")
      .eq("id", profile.organization_id)
      .maybeSingle();
    org = (data as OrgInfo) ?? null;
  }

  // 권한은 DB(app_current_role)와 같이 현재 기관의 활성 소속에서 정한다
  let role: Role | null = null;
  if (profile?.active) {
    if (profile.role === "system_admin") role = "system_admin";
    else role = memberships.find((m) => m.organization_id === profile.organization_id)?.role ?? null;
  }

  return {
    supabase,
    userId: user.id,
    email: user.email ?? "",
    name: profile?.name ?? user.email ?? "",
    role,
    org,
    memberships,
    inactive: profile ? !profile.active : false,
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
