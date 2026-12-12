import "server-only";
import type { AppContext } from "@/lib/auth/context";
import type { Exercise, RecommendationRule } from "@/lib/engines/recommend";

type DB = AppContext["supabase"];

export interface ExerciseRow extends Exercise {
  target_function: string | null;
  movement_type: string | null;
  cognitive_task: string | null;
  equipment: string | null;
  rest_time_sec: number | null;
  safety_condition: string | null;
  progression: string | null;
  regression: string | null;
  media_url: string | null;
  description: string | null;
  evidence_source: string | null;
}

export async function loadLibrary(db: DB): Promise<ExerciseRow[]> {
  const { data } = await db.from("exercise_library").select("*").neq("approval_status", "retired").order("exercise_code");
  return (data ?? []) as ExerciseRow[];
}

export async function loadRules(db: DB): Promise<RecommendationRule[]> {
  const { data } = await db.from("recommendation_rules").select("*").neq("approval_status", "retired");
  return (data ?? []) as RecommendationRule[];
}

export interface PlanRow {
  id: string;
  organization_id: string;
  member_id: string;
  analysis_id: string | null;
  function_type: string | null;
  goal: string | null;
  duration_weeks: number;
  sessions_per_week: number;
  status: "draft" | "approved" | "archived";
  rule_version: string | null;
  rationale: { rationale?: string[]; warnings?: string[] } | string[];
  uses_draft_content: boolean;
  staff_note: string | null;
  supersedes_plan_id: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface PlanItemRow {
  id: string;
  plan_id: string;
  exercise_id: string;
  slot: "warmup" | "main" | "cooldown";
  order_no: number;
  sets: number | null;
  repetition: number | null;
  duration_min: number | null;
  intensity: string | null;
  note: string | null;
  exercise_library: ExerciseRow | null;
}

export async function getPlan(db: DB, id: string) {
  const { data: plan } = await db.from("exercise_plans").select("*").eq("id", id).maybeSingle();
  if (!plan) return null;
  const { data: items } = await db
    .from("exercise_plan_items")
    .select("*, exercise_library(*)")
    .eq("plan_id", id)
    .order("order_no");
  return { plan: plan as PlanRow, items: (items ?? []) as PlanItemRow[] };
}

export function planRationale(p: PlanRow): { rationale: string[]; warnings: string[] } {
  if (Array.isArray(p.rationale)) return { rationale: p.rationale, warnings: [] };
  return { rationale: p.rationale.rationale ?? [], warnings: p.rationale.warnings ?? [] };
}
