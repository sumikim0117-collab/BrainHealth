import { describe, expect, it } from "vitest";
import {
  cognitiveDtc,
  computeResult,
  extractMetrics,
  gaitSpeed,
  motorDtc,
  sppbBalanceScore,
  type StoredResult,
} from "@/lib/engines/scoring";

describe("DTC 계산 (명세서 3.5)", () => {
  it("명세서 3.3 예시: 일반 1.12 m/s, 이중과제 0.86 m/s → Motor DTC 23.21%", () => {
    expect(motorDtc(1.12, 0.86)).toBeCloseTo(23.2143, 4);
  });
  it("분모가 0이거나 값이 없으면 계산을 보류한다", () => {
    expect(motorDtc(0, 0.5)).toBeNull();
    expect(motorDtc(null, 0.5)).toBeNull();
    expect(motorDtc(1.0, null)).toBeNull();
  });
  it("Cognitive DTC는 단위시간당 정답 수로 비교한다", () => {
    // 단일: 20개/30초, 이중: 12개/24초 → (0.6667-0.5)/0.6667 = 25%
    expect(cognitiveDtc(20, 30, 12, 24)).toBeCloseTo(25, 6);
  });
  it("단일과제 수행률이 0이면 보류", () => {
    expect(cognitiveDtc(0, 30, 5, 30)).toBeNull();
    expect(cognitiveDtc(10, 0, 5, 30)).toBeNull();
  });
});

describe("자동 채점", () => {
  it("보행속도 = 거리/시간", () => {
    expect(gaitSpeed(4, 3.57)).toBeCloseTo(1.1204, 4);
    expect(gaitSpeed(4, 0)).toBeNull();
  });
  it("SPPB 균형 점수", () => {
    expect(sppbBalanceScore(10, 10, 10)).toBe(4);
    expect(sppbBalanceScore(10, 10, 5)).toBe(3);
    expect(sppbBalanceScore(10, 10, 2.9)).toBe(2);
    expect(sppbBalanceScore(10, 8, null)).toBe(1); // 반 일렬 실패 → 일렬 미실시
    expect(sppbBalanceScore(7, null, null)).toBe(0);
    expect(sppbBalanceScore(null, null, null)).toBeNull();
  });
  it("악력은 시행 중 최대값", () => {
    expect(computeResult("GRIP", "completed", { trial1: 16.5, trial2: 17, trial3: "" }).value).toBe(17);
  });
  it("미실시 항목은 0이 아니라 null", () => {
    expect(computeResult("GRIP", "not_done", { trial1: 16 }).value).toBeNull();
    expect(computeResult("TUG", "stopped", { value: 12 }).value).toBeNull();
  });
});

describe("지표 추출", () => {
  const base = (code: string, value: number | null, extra: Partial<StoredResult> = {}): StoredResult => ({
    type_code: code,
    status: "completed",
    value,
    details: {},
    protocol: {},
    ...extra,
  });

  it("단일·이중과제에서 Motor DTC와 Cognitive DTC를 계산", () => {
    const { metrics } = extractMetrics([
      base("GAIT_4M", 1.12),
      base("DUAL_TASK", 0.86, { details: { single_correct: 20, single_time_sec: 30, dual_correct: 12, dual_time_sec: 24 } }),
    ]);
    expect(metrics.MOTOR_DTC).toBeCloseTo(23.21, 2);
    expect(metrics.COG_DTC).toBeCloseTo(25, 2);
  });

  it("보조기 사용 조건이 다르면 Motor DTC 보류", () => {
    const { metrics, notes } = extractMetrics([
      base("GAIT_4M", 1.0, { protocol: { assistive_device: "none" } }),
      base("DUAL_TASK", 0.8, { protocol: { assistive_device: "cane" } }),
    ]);
    expect(metrics.MOTOR_DTC).toBeNull();
    expect(notes.join()).toContain("보조기");
  });

  it("미실시 결과는 결측", () => {
    const { metrics } = extractMetrics([base("GRIP", null, { status: "not_done" })]);
    expect(metrics.GRIP).toBeNull();
  });
});
