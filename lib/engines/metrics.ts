/**
 * 분석·통계에 쓰는 지표 정의.
 * 평가도구(assessment_types) 하나가 여러 지표를 만들 수 있다.
 * 예: DUAL_TASK → DUAL_GAIT_SPEED, MOTOR_DTC, COG_DTC
 */
export type MetricCode =
  | "MOCA"
  | "CIST"
  | "GRIP"
  | "FIVE_STS"
  | "GAIT_SPEED"
  | "TUG"
  | "SPPB_BALANCE"
  | "DUAL_GAIT_SPEED"
  | "MOTOR_DTC"
  | "COG_DTC";

export type Domain = "cognition" | "strength" | "gait" | "balance" | "dual_task";

export interface MetricDef {
  code: MetricCode;
  label: string;
  unit: string;
  /** +1: 높을수록 양호, -1: 낮을수록 양호 */
  direction: 1 | -1;
  decimals: number;
  domain: Domain;
}

export const METRICS: Record<MetricCode, MetricDef> = {
  MOCA: { code: "MOCA", label: "MoCA", unit: "점", direction: 1, decimals: 0, domain: "cognition" },
  CIST: { code: "CIST", label: "CIST", unit: "점", direction: 1, decimals: 0, domain: "cognition" },
  GRIP: { code: "GRIP", label: "악력", unit: "kg", direction: 1, decimals: 1, domain: "strength" },
  FIVE_STS: { code: "FIVE_STS", label: "5회 의자 일어서기", unit: "초", direction: -1, decimals: 1, domain: "strength" },
  GAIT_SPEED: { code: "GAIT_SPEED", label: "일반 보행속도", unit: "m/s", direction: 1, decimals: 2, domain: "gait" },
  TUG: { code: "TUG", label: "TUG", unit: "초", direction: -1, decimals: 1, domain: "gait" },
  SPPB_BALANCE: { code: "SPPB_BALANCE", label: "SPPB 균형", unit: "점", direction: 1, decimals: 0, domain: "balance" },
  DUAL_GAIT_SPEED: { code: "DUAL_GAIT_SPEED", label: "이중과제 보행속도", unit: "m/s", direction: 1, decimals: 2, domain: "dual_task" },
  MOTOR_DTC: { code: "MOTOR_DTC", label: "Motor DTC", unit: "%", direction: -1, decimals: 1, domain: "dual_task" },
  COG_DTC: { code: "COG_DTC", label: "Cognitive DTC", unit: "%", direction: -1, decimals: 1, domain: "dual_task" },
};

export const METRIC_ORDER: MetricCode[] = [
  "MOCA",
  "CIST",
  "GRIP",
  "FIVE_STS",
  "GAIT_SPEED",
  "TUG",
  "SPPB_BALANCE",
  "DUAL_GAIT_SPEED",
  "MOTOR_DTC",
  "COG_DTC",
];

export const DOMAIN_LABELS: Record<Domain | "maintenance", string> = {
  cognition: "인지 건강",
  strength: "근력",
  gait: "보행·이동",
  balance: "균형",
  dual_task: "인지·운동 통합",
  maintenance: "건강 유지",
};

export type Metrics = Partial<Record<MetricCode, number | null>>;

export function formatMetric(code: MetricCode, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const def = METRICS[code];
  return `${value.toFixed(def.decimals)} ${def.unit}`;
}
