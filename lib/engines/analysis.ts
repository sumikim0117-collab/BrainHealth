/**
 * 평가 분석 엔진 (MODULE 04, ANL-001~009)
 * - 적용 가능한 평가 기준을 찾아 지표별 "관리 필요" 여부를 판정한다.
 * - Brain–Muscle Matrix로 TYPE A~D를 분류한다 (자체 추천 유형, 미검증. 질환 분류가 아님).
 * - 필수값·기준이 없으면 분류를 보류한다 (ANL-009).
 */
import { METRICS, type Domain, type MetricCode, type Metrics } from "./metrics";

export const ENGINE_VERSION = "analysis-1.0.0";

export interface ReferenceStandard {
  id: string;
  metric_code: string;
  reference_version: string;
  label: string;
  age_min: number | null;
  age_max: number | null;
  sex: "M" | "F" | null;
  education_min: number | null;
  education_max: number | null;
  cutoff_value: number | null;
  comparison: "lt" | "le" | "gt" | "ge" | null;
  direction: 1 | -1;
  reference_type: "screening" | "norm" | "change";
  mdc: number | null;
  mcid: number | null;
  source: string | null;
  validation_status: "draft" | "approved" | "retired";
}

export interface HealthInput {
  fall_history: boolean | null;
  fall_count_12m: number | null;
  assistive_device: string | null;
  pain: string | null;
  restriction_tags: string[];
  requires_medical_review: boolean;
}

export type FindingStatus = "flagged" | "ok" | "no_value" | "no_standard";

export interface Finding {
  metric: MetricCode;
  value: number | null;
  status: FindingStatus;
  standard_id?: string;
  label?: string;
  cutoff?: number;
  comparison?: string;
  reference_version?: string;
  draft?: boolean;
}

export type FunctionalStatus = "vulnerable" | "normal" | "unknown";
export type FunctionType = "A" | "B" | "C" | "D";

export interface SafetyFlag {
  code: string;
  level: "hold" | "caution";
  message: string;
}

export interface AnalysisInput {
  age: number;
  sex: "M" | "F";
  educationYears: number | null;
  metrics: Metrics;
  standards: ReferenceStandard[];
  health: HealthInput | null;
  hasSensitiveConsent: boolean;
  allowDraft: boolean;
}

export interface AnalysisOutput {
  findings: Partial<Record<MetricCode, Finding>>;
  cognitive_status: FunctionalStatus;
  physical_status: FunctionalStatus;
  function_type: FunctionType | null;
  hold_reasons: string[];
  priorities: (Domain | "maintenance")[];
  safety_flags: SafetyFlag[];
  uses_draft_standards: boolean;
}

export const FUNCTION_TYPE_LABELS: Record<FunctionType, string> = {
  A: "TYPE A — Active Brain",
  B: "TYPE B — Brain Focus",
  C: "TYPE C — Muscle Focus",
  D: "TYPE D — Brain & Muscle",
};

export const FUNCTION_TYPE_GOALS: Record<FunctionType, string> = {
  A: "건강 유지",
  B: "인지 집중관리",
  C: "근육 집중관리",
  D: "통합관리",
};

const REQUIRED_PHYSICAL: MetricCode[] = ["GRIP", "FIVE_STS", "GAIT_SPEED"];
const OPTIONAL_PHYSICAL: MetricCode[] = ["TUG", "SPPB_BALANCE"];

/** 지표·대상자 조건에 맞는 기준을 고른다. 승인 기준을 우선하고, 더 구체적인(성별·교육수준 지정) 기준을 우선한다. */
export function selectStandard(
  metric: MetricCode,
  age: number,
  sex: "M" | "F",
  educationYears: number | null,
  standards: ReferenceStandard[],
  allowDraft: boolean,
): ReferenceStandard | null {
  const candidates = standards.filter((s) => {
    if (s.metric_code !== metric) return false;
    if (s.reference_type === "change") return false;
    if (s.cutoff_value === null || s.comparison === null) return false;
    if (s.validation_status === "retired") return false;
    if (s.validation_status === "draft" && !allowDraft) return false;
    if (s.age_min !== null && age < s.age_min) return false;
    if (s.age_max !== null && age > s.age_max) return false;
    if (s.sex !== null && s.sex !== sex) return false;
    if (s.education_min !== null || s.education_max !== null) {
      if (educationYears === null) return false;
      if (s.education_min !== null && educationYears < s.education_min) return false;
      if (s.education_max !== null && educationYears > s.education_max) return false;
    }
    return true;
  });
  const score = (s: ReferenceStandard) =>
    (s.validation_status === "approved" ? 100 : 0) +
    (s.sex !== null ? 10 : 0) +
    (s.education_min !== null || s.education_max !== null ? 10 : 0) +
    (s.age_max !== null ? 1 : 0);
  candidates.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  return candidates[0] ?? null;
}

export function meetsCondition(value: number, comparison: "lt" | "le" | "gt" | "ge", cutoff: number): boolean {
  switch (comparison) {
    case "lt":
      return value < cutoff;
    case "le":
      return value <= cutoff;
    case "gt":
      return value > cutoff;
    case "ge":
      return value >= cutoff;
  }
}

function judge(metric: MetricCode, input: AnalysisInput): Finding {
  const value = input.metrics[metric] ?? null;
  if (value === null) return { metric, value, status: "no_value" };
  const std = selectStandard(metric, input.age, input.sex, input.educationYears, input.standards, input.allowDraft);
  if (!std || std.cutoff_value === null || std.comparison === null) return { metric, value, status: "no_standard" };
  return {
    metric,
    value,
    status: meetsCondition(value, std.comparison, std.cutoff_value) ? "flagged" : "ok",
    standard_id: std.id,
    label: std.label,
    cutoff: std.cutoff_value,
    comparison: std.comparison,
    reference_version: std.reference_version,
    draft: std.validation_status === "draft",
  };
}

export function analyze(input: AnalysisInput): AnalysisOutput {
  const findings: Partial<Record<MetricCode, Finding>> = {};
  for (const m of Object.keys(METRICS) as MetricCode[]) {
    if (m === "DUAL_GAIT_SPEED" || m === "COG_DTC") {
      // 기준 없이 값만 보여주는 연속형 지표
      findings[m] = { metric: m, value: input.metrics[m] ?? null, status: input.metrics[m] == null ? "no_value" : "no_standard" };
      continue;
    }
    findings[m] = judge(m, input);
  }

  const hold: string[] = [];

  // 인지기능: MoCA 우선, 없으면 CIST
  let cognitive: FunctionalStatus = "unknown";
  const cog = findings.MOCA?.status !== "no_value" ? findings.MOCA! : findings.CIST!;
  if (cog.status === "no_value") hold.push("인지기능 평가값(MoCA 또는 CIST)이 없습니다.");
  else if (cog.status === "no_standard") hold.push(`${METRICS[cog.metric].label}에 적용할 수 있는 평가 기준이 없습니다.`);
  else cognitive = cog.status === "flagged" ? "vulnerable" : "normal";

  // 신체기능: 필수 3항목 + 선택 항목
  let physical: FunctionalStatus = "unknown";
  const missing = REQUIRED_PHYSICAL.filter((m) => findings[m]!.status === "no_value");
  const noStd = REQUIRED_PHYSICAL.filter((m) => findings[m]!.status === "no_standard");
  if (missing.length) hold.push(`필수 신체기능 평가가 누락되었습니다: ${missing.map((m) => METRICS[m].label).join(", ")}`);
  if (noStd.length) hold.push(`적용할 평가 기준이 없습니다: ${noStd.map((m) => METRICS[m].label).join(", ")}`);
  if (!missing.length && !noStd.length) {
    const anyFlag = [...REQUIRED_PHYSICAL, ...OPTIONAL_PHYSICAL].some((m) => findings[m]!.status === "flagged");
    physical = anyFlag ? "vulnerable" : "normal";
  }

  let functionType: FunctionType | null = null;
  if (cognitive !== "unknown" && physical !== "unknown") {
    if (cognitive === "normal" && physical === "normal") functionType = "A";
    else if (cognitive === "vulnerable" && physical === "normal") functionType = "B";
    else if (cognitive === "normal" && physical === "vulnerable") functionType = "C";
    else functionType = "D";
  }

  // 관리 우선순위 (ANL-006)
  const flagged = (m: MetricCode) => findings[m]?.status === "flagged";
  const priorities: (Domain | "maintenance")[] = [];
  if (cognitive === "vulnerable") priorities.push("cognition");
  if (flagged("GRIP") || flagged("FIVE_STS")) priorities.push("strength");
  if (flagged("GAIT_SPEED") || flagged("TUG")) priorities.push("gait");
  if (flagged("SPPB_BALANCE")) priorities.push("balance");
  if (flagged("MOTOR_DTC")) priorities.push("dual_task");
  if (functionType === "A" && priorities.length === 0) priorities.push("maintenance");

  // 안전성 확인 (ANL-007)
  const safety: SafetyFlag[] = [];
  if (!input.hasSensitiveConsent) {
    safety.push({ code: "no_consent", level: "hold", message: "민감정보 처리 동의가 없어 운동 추천을 보류합니다." });
  }
  const h = input.health;
  if (!h) {
    safety.push({ code: "no_health_profile", level: "hold", message: "건강·안전 정보가 입력되지 않아 운동 추천을 보류합니다." });
  } else {
    if (h.requires_medical_review) {
      safety.push({ code: "medical_review", level: "hold", message: "의료진 확인이 필요한 대상으로 표시되어 운동 추천을 보류합니다. 추가 상담이 필요합니다." });
    }
    const falls = h.fall_count_12m ?? (h.fall_history ? 1 : 0);
    if (falls >= 2 || (falls >= 1 && flagged("TUG"))) {
      safety.push({ code: "high_fall_risk", level: "caution", message: "낙상 위험이 높아 지지 없이 서거나 걷는 동작을 제외합니다." });
    } else if (falls >= 1 || h.fall_history) {
      safety.push({ code: "fall_history", level: "caution", message: "최근 낙상 경험이 있습니다. 지지물 옆에서 실시하세요." });
    }
    if (h.assistive_device && h.assistive_device !== "none") {
      safety.push({ code: "assistive_device", level: "caution", message: "보조기 사용 대상으로 지지 기반 동작을 우선합니다." });
    }
    if (h.pain && h.pain.trim()) {
      safety.push({ code: "pain", level: "caution", message: `통증 보고: ${h.pain.trim()}` });
    }
    if (h.restriction_tags.length) {
      safety.push({ code: "restrictions", level: "caution", message: "운동 제한사항이 있어 해당 동작을 제외합니다." });
    }
  }

  const usesDraft = Object.values(findings).some((f) => f?.draft);

  return {
    findings,
    cognitive_status: cognitive,
    physical_status: physical,
    function_type: functionType,
    hold_reasons: hold,
    priorities,
    safety_flags: safety,
    uses_draft_standards: usesDraft,
  };
}

/** 만 나이 */
export function ageAt(birthDate: string, onDate: string): number {
  const b = new Date(birthDate + "T00:00:00Z");
  const d = new Date(onDate + "T00:00:00Z");
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  const m = d.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) age--;
  return age;
}
