import "server-only";
import type { AppContext } from "@/lib/auth/context";
import type { HealthInput } from "@/lib/engines/analysis";

type DB = AppContext["supabase"];

export interface MemberRow {
  id: string;
  organization_id: string;
  member_no: string;
  name: string;
  birth_date: string;
  sex: "M" | "F";
  height_cm: number | null;
  weight_kg: number | null;
  education_years: number | null;
  subjective_cognitive_complaint: boolean | null;
  status: "active" | "dormant" | "ended";
  registered_at: string;
  program_label: string | null;
  staff_id: string | null;
  created_at: string;
}

export interface HealthProfileRow extends HealthInput {
  id: string;
  member_id: string;
  conditions: string | null;
  medications: string | null;
  surgery_history: string | null;
  exercise_restrictions: string | null;
  activity_level: string | null;
  exercise_experience: string | null;
  created_at: string;
}

export async function getMember(db: DB, id: string): Promise<MemberRow | null> {
  const { data } = await db.from("members").select("*").eq("id", id).maybeSingle();
  return (data as MemberRow) ?? null;
}

export async function getLatestHealth(db: DB, memberId: string): Promise<HealthProfileRow | null> {
  const { data } = await db
    .from("health_profiles")
    .select("*")
    .eq("member_id", memberId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as HealthProfileRow) ?? null;
}

export interface ConsentStatus {
  personal: { granted: boolean; at: string } | null;
  sensitive: { granted: boolean; at: string } | null;
}

export async function getConsentStatus(db: DB, memberId: string): Promise<ConsentStatus> {
  const { data } = await db
    .from("consents")
    .select("consent_type, granted, recorded_at")
    .eq("member_id", memberId)
    .order("recorded_at", { ascending: false });
  const latest = (t: string) => {
    const row = (data ?? []).find((r) => r.consent_type === t);
    return row ? { granted: row.granted as boolean, at: row.recorded_at as string } : null;
  };
  return { personal: latest("personal"), sensitive: latest("sensitive") };
}

export function toHealthInput(h: HealthProfileRow | null): HealthInput | null {
  if (!h) return null;
  return {
    fall_history: h.fall_history,
    fall_count_12m: h.fall_count_12m,
    assistive_device: h.assistive_device,
    pain: h.pain,
    restriction_tags: h.restriction_tags ?? [],
    requires_medical_review: h.requires_medical_review,
  };
}

/** 현재 기관에 활성 소속된 강사·관리자 (담당자 선택 목록) */
export async function getOrgStaff(db: DB, orgId: string) {
  const { data } = await db.from("memberships").select("role, users(id, name, active)").eq("organization_id", orgId).eq("active", true);
  return ((data ?? []) as unknown as { role: string; users: { id: string; name: string; active: boolean } | null }[])
    .filter((m) => m.users?.active)
    .map((m) => ({ id: m.users!.id, name: m.users!.name, role: m.role, active: true }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}
