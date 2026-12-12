/**
 * 평가 채점·자동 계산 (ASM-005, ASM-007, 명세서 3.5)
 * 원칙: 계산에 필요한 값이 없거나 분모가 0이면 null(계산 보류)을 돌려준다. 0으로 대체하지 않는다.
 */
import type { Metrics } from "./metrics";

export type ResultStatus = "completed" | "stopped" | "not_done" | "retest_needed";

export const ASSESSMENT_CODES = [
  "MOCA",
  "CIST",
  "GRIP",
  "FIVE_STS",
  "GAIT_4M",
  "TUG",
  "SPPB_BALANCE",
  "DUAL_TASK",
] as const;
export type AssessmentCode = (typeof ASSESSMENT_CODES)[number];

export interface StoredResult {
  type_code: string;
  status: ResultStatus;
  value: number | null;
  details: Record<string, unknown>;
  protocol: Record<string, unknown>;
}

export function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 보행속도(m/s) = 거리 / 시간 */
export function gaitSpeed(distanceM: number | null, timeSec: number | null): number | null {
  if (distanceM === null || timeSec === null || distanceM <= 0 || timeSec <= 0) return null;
  return distanceM / timeSec;
}

/**
 * SPPB 균형 하위점수 (0–4)
 * 나란히 서기 10초 → 1점, 반 일렬 서기 10초 → 1점, 일렬 서기 10초 → 2점 / 3–9.99초 → 1점 / 3초 미만 → 0점.
 * 앞 단계를 10초 유지하지 못하면 다음 단계는 실시하지 않으며 0점으로 처리한다(표준 프로토콜).
 */
export function sppbBalanceScore(
  sideBySideSec: number | null,
  semiTandemSec: number | null,
  tandemSec: number | null,
): number | null {
  if (sideBySideSec === null) return null;
  if (sideBySideSec < 10) return 0;
  let score = 1;
  if (semiTandemSec === null) return null;
  if (semiTandemSec < 10) return score;
  score += 1;
  if (tandemSec === null) return null;
  if (tandemSec >= 10) score += 2;
  else if (tandemSec >= 3) score += 1;
  return score;
}

/** Motor DTC(%) = (일반 보행속도 − 이중과제 보행속도) / 일반 보행속도 × 100 */
export function motorDtc(singleSpeed: number | null, dualSpeed: number | null): number | null {
  if (singleSpeed === null || dualSpeed === null || singleSpeed <= 0) return null;
  return ((singleSpeed - dualSpeed) / singleSpeed) * 100;
}

/**
 * Cognitive DTC(%) = (단일 수행률 − 이중 수행률) / 단일 수행률 × 100
 * 수행률 = 정답 수 / 수행시간(초). 측정시간이 달라도 같은 정의의 단위시간당 수행률로 비교한다.
 */
export function cognitiveDtc(
  singleCorrect: number | null,
  singleTimeSec: number | null,
  dualCorrect: number | null,
  dualTimeSec: number | null,
): number | null {
  if (singleCorrect === null || singleTimeSec === null || dualCorrect === null || dualTimeSec === null) return null;
  if (singleTimeSec <= 0 || dualTimeSec <= 0) return null;
  const singleRate = singleCorrect / singleTimeSec;
  const dualRate = dualCorrect / dualTimeSec;
  if (singleRate <= 0) return null;
  return ((singleRate - dualRate) / singleRate) * 100;
}

/**
 * 입력 화면의 원자료로 대표값(value)과 자동 계산값(details.computed)을 만든다.
 * 미실시·중단이면 value는 null.
 */
export function computeResult(
  code: AssessmentCode,
  status: ResultStatus,
  raw: Record<string, unknown>,
): { value: number | null; details: Record<string, unknown> } {
  const details: Record<string, unknown> = { ...raw };
  if (status !== "completed") return { value: null, details };

  switch (code) {
    case "GRIP": {
      const trials = [num(raw.trial1), num(raw.trial2), num(raw.trial3)].filter((v): v is number => v !== null);
      const value = trials.length ? Math.max(...trials) : null;
      return { value, details: { ...details, computed: { max: value, trials: trials.length } } };
    }
    case "GAIT_4M": {
      const speed = gaitSpeed(num(raw.distance_m), num(raw.time_sec));
      const value = speed === null ? null : round(speed, 3);
      return { value, details: { ...details, computed: { speed: value } } };
    }
    case "SPPB_BALANCE": {
      const value = sppbBalanceScore(num(raw.side_by_side_sec), num(raw.semi_tandem_sec), num(raw.tandem_sec));
      return { value, details: { ...details, computed: { score: value } } };
    }
    case "DUAL_TASK": {
      const speed = gaitSpeed(num(raw.distance_m), num(raw.time_sec));
      const value = speed === null ? null : round(speed, 3);
      return { value, details: { ...details, computed: { dual_speed: value } } };
    }
    default: {
      return { value: num(raw.value), details };
    }
  }
}

export interface MetricExtraction {
  metrics: Metrics;
  notes: string[];
}

/** 한 평가 회차의 결과에서 분석·통계용 지표를 뽑는다 */
export function extractMetrics(results: StoredResult[]): MetricExtraction {
  const byCode = new Map(results.map((r) => [r.type_code, r]));
  const done = (code: string) => {
    const r = byCode.get(code);
    return r && r.status === "completed" ? r : undefined;
  };
  const metrics: Metrics = {};
  const notes: string[] = [];

  for (const code of ["MOCA", "CIST", "GRIP", "FIVE_STS", "TUG", "SPPB_BALANCE"] as const) {
    const r = done(code);
    metrics[code] = r ? num(r.value) : null;
  }
  const gait = done("GAIT_4M");
  metrics.GAIT_SPEED = gait ? num(gait.value) : null;

  const dual = done("DUAL_TASK");
  metrics.DUAL_GAIT_SPEED = dual ? num(dual.value) : null;
  metrics.MOTOR_DTC = null;
  metrics.COG_DTC = null;

  if (dual) {
    const d = dual.details;
    const sameDevice =
      !gait || (gait.protocol.assistive_device ?? "none") === (dual.protocol.assistive_device ?? "none");
    if (!gait) {
      notes.push("일반 보행속도가 없어 Motor DTC 계산을 보류했습니다.");
    } else if (!sameDevice) {
      notes.push("단일·이중과제 보행의 보조기 사용 조건이 달라 Motor DTC 계산을 보류했습니다.");
    } else {
      const v = motorDtc(metrics.GAIT_SPEED ?? null, metrics.DUAL_GAIT_SPEED ?? null);
      metrics.MOTOR_DTC = v === null ? null : round(v, 2);
      if (v === null) notes.push("Motor DTC 계산에 필요한 값이 부족합니다.");
    }
    const c = cognitiveDtc(num(d.single_correct), num(d.single_time_sec), num(d.dual_correct), num(d.dual_time_sec));
    metrics.COG_DTC = c === null ? null : round(c, 2);
    if (c === null) notes.push("인지과제 자료가 부족하거나 단일과제 수행률이 0이어서 Cognitive DTC 계산을 보류했습니다.");
  }
  return { metrics, notes };
}
