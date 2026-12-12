/**
 * 규칙 기반 맞춤 운동 추천 엔진 (MODULE 06, EXR-002~004)
 * 머신러닝·생성형 AI가 아니라, DB에 저장된 추천 규칙과 운동 콘텐츠를 고정된 순서로 매칭한다.
 * 결과는 항상 "초안"이며 담당자 승인 전에는 확정되지 않는다 (EXR-007).
 */
import type { FunctionType, AnalysisOutput, HealthInput } from "./analysis";
import { FUNCTION_TYPE_GOALS } from "./analysis";
import { METRICS, type MetricCode } from "./metrics";

export const RECOMMEND_VERSION = "recommend-1.0.0";

export type Slot = "warmup" | "main" | "cooldown";
export type ApprovalStatus = "draft" | "approved" | "retired";

export interface Exercise {
  id: string;
  exercise_code: string;
  name: string;
  category: string;
  subcategory: string;
  assessment_mapping: string[];
  difficulty_level: number;
  position: "seated" | "standing" | "floor" | "walking";
  duration_min: number | null;
  repetition: number | null;
  sets: number | null;
  intensity: string | null;
  contraindication_tags: string[];
  approval_status: ApprovalStatus;
}

export interface RuleSlot {
  slot: Slot;
  subcategory: string;
  count: number;
  max_difficulty?: number;
}

export interface RecommendationRule {
  id: string;
  rule_version: string;
  rule_kind: "type_template" | "finding_addon";
  condition_key: string;
  goal: string;
  slots: RuleSlot[];
  priority: number;
  approval_status: ApprovalStatus;
}

export interface PlanItemDraft {
  exercise_id: string;
  exercise_code: string;
  name: string;
  slot: Slot;
  order_no: number;
  sets: number | null;
  repetition: number | null;
  duration_min: number | null;
  intensity: string | null;
}

export interface RecommendInput {
  analysis: Pick<AnalysisOutput, "function_type" | "findings" | "hold_reasons" | "safety_flags">;
  health: HealthInput | null;
  library: Exercise[];
  rules: RecommendationRule[];
  allowDraft: boolean;
}

export type RecommendOutput =
  | { status: "hold"; reasons: string[] }
  | {
      status: "ok";
      function_type: FunctionType;
      goal: string;
      rule_version: string;
      items: PlanItemDraft[];
      rationale: string[];
      warnings: string[];
      uses_draft_content: boolean;
    };

export const SUBCATEGORY_LABELS: Record<string, string> = {
  warmup: "준비운동",
  cooldown: "정리운동",
  strength_lower: "하지 근력",
  strength_upper: "상지 근력",
  strength_core: "코어",
  balance_gait: "균형·보행",
  aerobic: "유산소·기능운동",
  memory: "기억력",
  attention: "주의력",
  executive: "집행기능",
  language: "언어기능",
  visuospatial: "시공간기능",
  dual_task: "인지·운동 이중과제",
};

export const RESTRICTION_TAG_LABELS: Record<string, string> = {
  knee: "무릎 통증·제한",
  back: "허리 통증·제한",
  shoulder: "어깨 통증·제한",
  wrist: "손목 통증·제한",
  floor: "바닥 동작 불가",
  standing_unsupported: "지지 없는 서기·보행 불가",
  dizziness: "어지럼증",
};

/** 기능 유형별 목표 난이도 상한 */
const TYPE_DIFFICULTY: Record<FunctionType, number> = { A: 3, B: 2, C: 2, D: 1 };
const SLOT_ORDER: Slot[] = ["warmup", "main", "cooldown"];

function usable(status: ApprovalStatus, allowDraft: boolean) {
  return status === "approved" || (allowDraft && status === "draft");
}

export function recommend(input: RecommendInput): RecommendOutput {
  const { analysis, health, allowDraft } = input;

  // 1. 안전성 확인: 위험 또는 자료 부족이면 추천 보류 (6.1 흐름도)
  const reasons: string[] = [];
  if (analysis.function_type === null) {
    reasons.push("기능 유형 분류가 보류되어 추천할 수 없습니다.", ...analysis.hold_reasons);
  }
  for (const f of analysis.safety_flags) if (f.level === "hold") reasons.push(f.message);
  if (reasons.length || analysis.function_type === null) return { status: "hold", reasons };
  const type = analysis.function_type;

  // 2. 규칙 선택
  const rules = input.rules.filter((r) => usable(r.approval_status, allowDraft));
  const pickRule = (kind: RecommendationRule["rule_kind"], key: string) =>
    rules
      .filter((r) => r.rule_kind === kind && r.condition_key === key)
      .sort(
        (a, b) =>
          (b.approval_status === "approved" ? 1 : 0) - (a.approval_status === "approved" ? 1 : 0) ||
          a.priority - b.priority ||
          b.rule_version.localeCompare(a.rule_version),
      )[0];

  const template = pickRule("type_template", type);
  if (!template) {
    return { status: "hold", reasons: [`기능 유형 ${type}에 사용할 수 있는 추천 규칙이 없습니다.`] };
  }

  const rationale: string[] = [`기능 유형 ${type} (${FUNCTION_TYPE_GOALS[type]}) 프로그램 구성 규칙을 적용했습니다.`];
  const warnings: string[] = [];
  let usesDraft = template.approval_status === "draft";

  // 슬롯 병합: (slot, subcategory)별 필요 개수 = 템플릿과 추가 규칙 중 큰 값
  const need = new Map<string, RuleSlot>();
  const keyOf = (s: RuleSlot) => `${s.slot}:${s.subcategory}`;
  for (const s of template.slots) need.set(keyOf(s), { ...s });

  const flaggedMetrics = (Object.values(analysis.findings).filter((f) => f?.status === "flagged") as { metric: MetricCode }[]).map(
    (f) => f.metric,
  );
  for (const m of flaggedMetrics) {
    const addon = pickRule("finding_addon", m === "CIST" ? "MOCA" : m);
    if (!addon) continue;
    if (addon.approval_status === "draft") usesDraft = true;
    const added: string[] = [];
    for (const s of addon.slots) {
      const cur = need.get(keyOf(s));
      if (!cur) {
        need.set(keyOf(s), { ...s });
        added.push(SUBCATEGORY_LABELS[s.subcategory] ?? s.subcategory);
      } else if (cur.count < s.count) {
        cur.count = s.count;
      }
    }
    rationale.push(
      `${METRICS[m].label} 관리 필요 → ${addon.goal}` + (added.length ? ` (${added.join(", ")} 추가)` : " (기존 구성에 포함)"),
    );
  }

  // 3. 안전 필터 (EXR-004)
  const excluded = new Set(health?.restriction_tags ?? []);
  const highFall = analysis.safety_flags.some((f) => f.code === "high_fall_risk");
  const device = health?.assistive_device ?? "none";
  if (highFall || device === "walker" || device === "wheelchair") excluded.add("standing_unsupported");
  const seatedOnly = device === "wheelchair";
  const supportCap = highFall || device === "walker" || device === "cane" ? 1 : 3;

  if (excluded.size) {
    rationale.push(`제외한 동작: ${[...excluded].map((t) => RESTRICTION_TAG_LABELS[t] ?? t).join(", ")} 관련`);
  }
  if (seatedOnly) rationale.push("휠체어 사용: 앉아서 하는 동작만 선택했습니다.");
  if (supportCap === 1) rationale.push("낙상 위험·보조기 사용: 서서 하는 동작은 난이도 1단계로 제한했습니다.");

  const typeCap = TYPE_DIFFICULTY[type];
  const used = new Set<string>();
  const items: PlanItemDraft[] = [];

  const slots = [...need.values()].sort(
    (a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot),
  );

  for (const s of slots) {
    const cap = Math.min(s.max_difficulty ?? 3, typeCap);
    const candidates = input.library
      .filter((e) => usable(e.approval_status, allowDraft))
      .filter((e) => e.subcategory === s.subcategory && !used.has(e.id))
      .filter((e) => !e.contraindication_tags.some((t) => excluded.has(t)))
      .filter((e) => !seatedOnly || e.position === "seated")
      .filter((e) => e.difficulty_level <= (e.position === "seated" ? cap : Math.min(cap, supportCap)))
      .sort((a, b) => {
        const rel = (e: Exercise) => e.assessment_mapping.filter((m) => flaggedMetrics.includes(m as MetricCode)).length;
        return (
          b.difficulty_level - a.difficulty_level || // 상한 안에서 가장 알맞은 난이도
          rel(b) - rel(a) || // 관리 필요 지표와 연계된 운동 우선
          a.exercise_code.localeCompare(b.exercise_code)
        );
      });

    const picked = candidates.slice(0, s.count);
    if (picked.length < s.count) {
      warnings.push(
        `${SUBCATEGORY_LABELS[s.subcategory] ?? s.subcategory}: 조건에 맞는 운동이 ${s.count}개 필요하지만 ${picked.length}개만 찾았습니다. 담당자가 직접 추가하세요.`,
      );
    }
    for (const e of picked) {
      used.add(e.id);
      if (e.approval_status === "draft") usesDraft = true;
      items.push({
        exercise_id: e.id,
        exercise_code: e.exercise_code,
        name: e.name,
        slot: s.slot,
        order_no: 0,
        sets: e.sets,
        repetition: e.repetition,
        duration_min: e.duration_min,
        intensity: e.intensity,
      });
    }
  }

  items.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  items.forEach((it, i) => (it.order_no = i + 1));

  return {
    status: "ok",
    function_type: type,
    goal: template.goal,
    rule_version: template.rule_version,
    items,
    rationale,
    warnings,
    uses_draft_content: usesDraft,
  };
}
