/**
 * 측정 프로토콜 동일성 확인 (명세서 3.4: 재평가 시 동일 프로토콜 여부 확인)
 * 사전·사후 비교와 통계는 프로토콜이 같은 쌍만 사용한다.
 */
import type { StoredResult } from "./scoring";
import type { MetricCode } from "./metrics";

const KEYS: Record<string, { from: "protocol" | "details"; key: string; label: string }[]> = {
  MOCA: [{ from: "protocol", key: "version", label: "검사 버전" }],
  CIST: [{ from: "protocol", key: "version", label: "검사 버전" }],
  GRIP: [
    { from: "protocol", key: "hand", label: "측정 손" },
    { from: "protocol", key: "posture", label: "측정 자세" },
  ],
  FIVE_STS: [{ from: "protocol", key: "arms_crossed", label: "팔짱 여부" }],
  GAIT_4M: [
    { from: "details", key: "distance_m", label: "측정 거리" },
    { from: "protocol", key: "start", label: "출발 방식" },
    { from: "protocol", key: "assistive_device", label: "보조기" },
  ],
  TUG: [{ from: "protocol", key: "assistive_device", label: "보조기" }],
  SPPB_BALANCE: [],
  DUAL_TASK: [
    { from: "details", key: "distance_m", label: "측정 거리" },
    { from: "details", key: "task_type", label: "인지과제 종류" },
    { from: "protocol", key: "assistive_device", label: "보조기" },
  ],
};

/** 평가도구 → 그 도구에서 나오는 지표 */
export const METRICS_BY_TYPE: Record<string, MetricCode[]> = {
  MOCA: ["MOCA"],
  CIST: ["CIST"],
  GRIP: ["GRIP"],
  FIVE_STS: ["FIVE_STS"],
  GAIT_4M: ["GAIT_SPEED", "MOTOR_DTC"],
  TUG: ["TUG"],
  SPPB_BALANCE: ["SPPB_BALANCE"],
  DUAL_TASK: ["DUAL_GAIT_SPEED", "MOTOR_DTC", "COG_DTC"],
};

function norm(v: unknown): string {
  if (v === undefined || v === null || v === "") return "";
  return String(v);
}

export interface ProtocolDiff {
  type_code: string;
  label: string;
  before: string;
  after: string;
}

export function compareProtocols(baseline: StoredResult[], followup: StoredResult[]): ProtocolDiff[] {
  const diffs: ProtocolDiff[] = [];
  const base = new Map(baseline.map((r) => [r.type_code, r]));
  for (const r of followup) {
    const b = base.get(r.type_code);
    if (!b) continue;
    for (const k of KEYS[r.type_code] ?? []) {
      const before = norm((k.from === "protocol" ? b.protocol : b.details)[k.key]);
      const after = norm((k.from === "protocol" ? r.protocol : r.details)[k.key]);
      if (before !== after) diffs.push({ type_code: r.type_code, label: k.label, before, after });
    }
  }
  return diffs;
}

/** 프로토콜이 달라 비교에서 제외해야 하는 지표 */
export function mismatchedMetrics(diffs: ProtocolDiff[]): Set<MetricCode> {
  const s = new Set<MetricCode>();
  for (const d of diffs) for (const m of METRICS_BY_TYPE[d.type_code] ?? []) s.add(m);
  return s;
}
