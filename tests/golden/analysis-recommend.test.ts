import { describe, expect, it } from "vitest";
import { analyze, ageAt, selectStandard, type HealthInput, type ReferenceStandard } from "@/lib/engines/analysis";
import { recommend, type Exercise, type RecommendationRule } from "@/lib/engines/recommend";

const std = (o: Partial<ReferenceStandard> & Pick<ReferenceStandard, "id" | "metric_code" | "cutoff_value" | "comparison">): ReferenceStandard => ({
  reference_version: "t1",
  label: o.metric_code,
  age_min: 60,
  age_max: null,
  sex: null,
  education_min: null,
  education_max: null,
  direction: 1,
  reference_type: "screening",
  mdc: null,
  mcid: null,
  source: null,
  validation_status: "approved",
  ...o,
});

const STANDARDS: ReferenceStandard[] = [
  std({ id: "g-m", metric_code: "GRIP", sex: "M", cutoff_value: 28, comparison: "lt" }),
  std({ id: "g-f", metric_code: "GRIP", sex: "F", cutoff_value: 18, comparison: "lt" }),
  std({ id: "s", metric_code: "FIVE_STS", cutoff_value: 12, comparison: "ge", direction: -1 }),
  std({ id: "gs", metric_code: "GAIT_SPEED", cutoff_value: 1.0, comparison: "lt" }),
  std({ id: "tug", metric_code: "TUG", cutoff_value: 13.5, comparison: "ge", direction: -1 }),
  std({ id: "b", metric_code: "SPPB_BALANCE", cutoff_value: 4, comparison: "lt" }),
  std({ id: "m", metric_code: "MOCA", cutoff_value: 23, comparison: "lt" }),
];

const HEALTH: HealthInput = {
  fall_history: false,
  fall_count_12m: 0,
  assistive_device: "none",
  pain: null,
  restriction_tags: [],
  requires_medical_review: false,
};

// 명세서 3.3 예시 회원 A: 여성 72세, MoCA 23, 악력 17, 5STS 12.8, TUG 10.2, SPPB 4, 보행 1.12
const memberA = {
  age: 72,
  sex: "F" as const,
  educationYears: 9,
  metrics: { MOCA: 23, GRIP: 17, FIVE_STS: 12.8, TUG: 10.2, SPPB_BALANCE: 4, GAIT_SPEED: 1.12, DUAL_GAIT_SPEED: 0.86, MOTOR_DTC: 23.21 },
  standards: STANDARDS,
  health: HEALTH,
  hasSensitiveConsent: true,
  allowDraft: false,
};

describe("평가 분석 엔진", () => {
  it("회원 A: 인지 양호(23은 23 미만 아님) + 악력·5STS 관리 필요 → TYPE C", () => {
    const r = analyze(memberA);
    expect(r.findings.GRIP?.status).toBe("flagged");
    expect(r.findings.FIVE_STS?.status).toBe("flagged");
    expect(r.findings.GAIT_SPEED?.status).toBe("ok");
    expect(r.cognitive_status).toBe("normal");
    expect(r.physical_status).toBe("vulnerable");
    expect(r.function_type).toBe("C");
    expect(r.priorities).toEqual(["strength"]);
    expect(r.hold_reasons).toEqual([]);
  });

  it("필수 평가 누락 시 분류 보류 (ANL-009)", () => {
    const r = analyze({ ...memberA, metrics: { ...memberA.metrics, FIVE_STS: null } });
    expect(r.function_type).toBeNull();
    expect(r.hold_reasons.join()).toContain("5회 의자 일어서기");
  });

  it("CIST는 규준이 없으면 보류", () => {
    const r = analyze({ ...memberA, metrics: { ...memberA.metrics, MOCA: null, CIST: 20 } });
    expect(r.function_type).toBeNull();
    expect(r.hold_reasons.join()).toContain("CIST");
  });

  it("draft 기준은 허용하지 않으면 사용하지 않는다", () => {
    const drafts = STANDARDS.map((s) => ({ ...s, validation_status: "draft" as const }));
    expect(analyze({ ...memberA, standards: drafts }).function_type).toBeNull();
    const r = analyze({ ...memberA, standards: drafts, allowDraft: true });
    expect(r.function_type).toBe("C");
    expect(r.uses_draft_standards).toBe(true);
  });

  it("승인 기준을 draft보다 우선, 성별 지정 기준을 우선", () => {
    const list = [
      std({ id: "a", metric_code: "GRIP", cutoff_value: 20, comparison: "lt", validation_status: "draft" }),
      std({ id: "b", metric_code: "GRIP", cutoff_value: 18, comparison: "lt", sex: "F" }),
      std({ id: "c", metric_code: "GRIP", cutoff_value: 19, comparison: "lt" }),
    ];
    expect(selectStandard("GRIP", 70, "F", null, list, true)?.id).toBe("b");
  });

  it("의료진 확인 필요 표시는 추천 보류 플래그", () => {
    const r = analyze({ ...memberA, health: { ...HEALTH, requires_medical_review: true } });
    expect(r.safety_flags.some((f) => f.level === "hold")).toBe(true);
  });

  it("만 나이", () => {
    expect(ageAt("1954-06-15", "2026-06-14")).toBe(71);
    expect(ageAt("1954-06-15", "2026-06-15")).toBe(72);
  });
});

// ---------------------------------------------------------------------
const ex = (code: string, sub: string, o: Partial<Exercise> = {}): Exercise => ({
  id: code,
  exercise_code: code,
  name: code,
  category: "MUSCLE",
  subcategory: sub,
  assessment_mapping: [],
  difficulty_level: 1,
  position: "seated",
  duration_min: null,
  repetition: 10,
  sets: 2,
  intensity: null,
  contraindication_tags: [],
  approval_status: "approved",
  ...o,
});

const LIB: Exercise[] = [
  ex("W1", "warmup"),
  ex("C1", "cooldown"),
  ex("L1", "strength_lower", { difficulty_level: 2, position: "standing", contraindication_tags: ["knee"], assessment_mapping: ["FIVE_STS"] }),
  ex("L2", "strength_lower", { assessment_mapping: ["FIVE_STS"] }),
  ex("L3", "strength_lower", { difficulty_level: 1, position: "standing" }),
  ex("U1", "strength_upper", { assessment_mapping: ["GRIP"] }),
  ex("K1", "strength_core"),
  ex("B1", "balance_gait", { difficulty_level: 2, position: "walking", contraindication_tags: ["standing_unsupported"] }),
  ex("B2", "balance_gait", { position: "standing" }),
];

const RULES: RecommendationRule[] = [
  {
    id: "r1",
    rule_version: "v1",
    rule_kind: "type_template",
    condition_key: "C",
    goal: "근육 집중관리",
    priority: 10,
    approval_status: "approved",
    slots: [
      { slot: "warmup", subcategory: "warmup", count: 1 },
      { slot: "main", subcategory: "strength_lower", count: 2 },
      { slot: "main", subcategory: "strength_upper", count: 1 },
      { slot: "main", subcategory: "strength_core", count: 1 },
      { slot: "main", subcategory: "balance_gait", count: 1 },
      { slot: "cooldown", subcategory: "cooldown", count: 1 },
    ],
  },
];

describe("운동 추천 엔진", () => {
  const analysis = analyze(memberA);

  it("TYPE C 템플릿으로 준비→본운동→정리 순서의 프로그램을 만든다", () => {
    const r = recommend({ analysis, health: HEALTH, library: LIB, rules: RULES, allowDraft: false });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.items[0].slot).toBe("warmup");
    expect(r.items.at(-1)!.slot).toBe("cooldown");
    expect(r.items.map((i) => i.exercise_code)).toContain("U1");
    expect(r.items.filter((i) => i.slot === "main").length).toBe(5);
  });

  it("무릎 제한이 있으면 해당 운동을 제외한다 (EXR-004)", () => {
    const r = recommend({ analysis, health: { ...HEALTH, restriction_tags: ["knee"] }, library: LIB, rules: RULES, allowDraft: false });
    if (r.status !== "ok") throw new Error("hold");
    expect(r.items.map((i) => i.exercise_code)).not.toContain("L1");
  });

  it("보행기 사용 시 지지 없는 보행 동작 제외", () => {
    const r = recommend({ analysis, health: { ...HEALTH, assistive_device: "walker" }, library: LIB, rules: RULES, allowDraft: false });
    if (r.status !== "ok") throw new Error("hold");
    expect(r.items.map((i) => i.exercise_code)).not.toContain("B1");
    expect(r.items.map((i) => i.exercise_code)).toContain("B2");
  });

  it("위험 조건이면 추천 보류", () => {
    const risky = analyze({ ...memberA, health: { ...HEALTH, requires_medical_review: true } });
    const r = recommend({ analysis: risky, health: HEALTH, library: LIB, rules: RULES, allowDraft: false });
    expect(r.status).toBe("hold");
  });

  it("분류 보류 시 추천 보류", () => {
    const held = analyze({ ...memberA, metrics: { ...memberA.metrics, GRIP: null } });
    expect(recommend({ analysis: held, health: HEALTH, library: LIB, rules: RULES, allowDraft: false }).status).toBe("hold");
  });

  it("같은 입력이면 같은 결과 (결정적)", () => {
    const a = recommend({ analysis, health: HEALTH, library: LIB, rules: RULES, allowDraft: false });
    const b = recommend({ analysis, health: HEALTH, library: [...LIB].reverse(), rules: RULES, allowDraft: false });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
