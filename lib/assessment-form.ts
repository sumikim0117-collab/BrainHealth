/**
 * P0 평가 항목 입력 정의 (명세서 3.1, 3.4) — 화면 렌더링과 서버 검증에 함께 사용한다.
 * 장비 연동 없이 담당자가 직접 측정·입력한다.
 */
import { ASSESSMENT_CODES, type AssessmentCode, type ResultStatus } from "@/lib/engines/scoring";
import { MOCA_DOMAINS, mocaDomainSum, mocaExpectedTotal } from "@/lib/moca";

export type FieldKind = "number" | "text" | "select" | "checkbox";

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  target: "raw" | "protocol";
  unit?: string;
  min?: number;
  max?: number;
  step?: string;
  options?: [string, string][];
  defaultValue?: string;
  /** 상태가 '완료'일 때 필수 */
  required?: boolean;
  hint?: string;
}

export interface ItemDef {
  code: AssessmentCode;
  name: string;
  category: string;
  fields: FieldDef[];
  note?: string;
}

const DEVICE: FieldDef = {
  key: "assistive_device",
  label: "보조기 사용",
  kind: "select",
  target: "protocol",
  options: [
    ["none", "없음"],
    ["cane", "지팡이"],
    ["walker", "보행기"],
    ["other", "기타"],
  ],
  defaultValue: "none",
};
const EQUIPMENT: FieldDef = { key: "equipment", label: "측정장비·방법", kind: "text", target: "protocol" };
const NOTE: FieldDef = { key: "note", label: "비고", kind: "text", target: "protocol" };

export const ITEM_DEFS: ItemDef[] = [
  {
    code: "MOCA",
    name: "MoCA",
    category: "Brain",
    note: "MoCA와 CIST 중 기관에서 사용하는 검사 하나를 입력합니다. 검사 결과는 치매 진단이 아닙니다. 영역별 점수를 모두 입력하면 총점과 합계가 맞는지 확인합니다.",
    fields: [
      ...MOCA_DOMAINS.map(
        (d): FieldDef => ({ key: d.key, label: d.label, kind: "number", target: "raw", unit: `/${d.max}`, min: 0, max: d.max, step: "1" }),
      ),
      { key: "value", label: "총점", kind: "number", target: "raw", unit: "점", min: 0, max: 30, step: "1", required: true },
      { key: "version", label: "검사 버전", kind: "text", target: "protocol", defaultValue: "MoCA-K" },
      { key: "education_adjusted", label: "교육수준 보정 점수 반영", kind: "checkbox", target: "protocol" },
      NOTE,
    ],
  },
  {
    code: "CIST",
    name: "CIST",
    category: "Brain",
    fields: [
      { key: "value", label: "총점", kind: "number", target: "raw", unit: "점", min: 0, max: 30, step: "1", required: true },
      { key: "version", label: "검사 버전", kind: "text", target: "protocol", defaultValue: "CIST" },
      NOTE,
    ],
  },
  {
    code: "GRIP",
    name: "악력",
    category: "Muscle",
    note: "최대값을 대표값으로 사용합니다.",
    fields: [
      { key: "trial1", label: "1회", kind: "number", target: "raw", unit: "kg", min: 0, max: 80, step: "0.1", required: true },
      { key: "trial2", label: "2회", kind: "number", target: "raw", unit: "kg", min: 0, max: 80, step: "0.1" },
      { key: "trial3", label: "3회", kind: "number", target: "raw", unit: "kg", min: 0, max: 80, step: "0.1" },
      {
        key: "hand",
        label: "측정 손",
        kind: "select",
        target: "protocol",
        options: [
          ["dominant", "주로 쓰는 손"],
          ["right", "오른손"],
          ["left", "왼손"],
          ["both_max", "양손 중 최대"],
        ],
        defaultValue: "both_max",
      },
      {
        key: "posture",
        label: "측정 자세",
        kind: "select",
        target: "protocol",
        options: [
          ["seated", "앉아서"],
          ["standing", "서서"],
        ],
        defaultValue: "seated",
      },
      EQUIPMENT,
    ],
  },
  {
    code: "FIVE_STS",
    name: "5회 의자 일어서기 (5STS)",
    category: "Muscle",
    fields: [
      { key: "value", label: "수행시간", kind: "number", target: "raw", unit: "초", min: 3, max: 60, step: "0.01", required: true },
      { key: "arms_crossed", label: "팔짱 낀 상태로 실시", kind: "checkbox", target: "protocol", defaultValue: "on" },
      { key: "chair_height_cm", label: "의자 높이", kind: "number", target: "protocol", unit: "cm", min: 30, max: 60, step: "1" },
      NOTE,
    ],
  },
  {
    code: "GAIT_4M",
    name: "4m 일반 보행속도",
    category: "Mobility",
    note: "거리와 시간으로 보행속도(m/s)를 자동 계산합니다.",
    fields: [
      { key: "distance_m", label: "측정 거리", kind: "number", target: "raw", unit: "m", min: 2, max: 10, step: "0.1", defaultValue: "4", required: true },
      { key: "time_sec", label: "보행 시간", kind: "number", target: "raw", unit: "초", min: 1, max: 60, step: "0.01", required: true },
      {
        key: "start",
        label: "출발 방식",
        kind: "select",
        target: "protocol",
        options: [
          ["static", "정지 출발"],
          ["dynamic", "가속 구간 포함"],
        ],
        defaultValue: "static",
      },
      DEVICE,
      EQUIPMENT,
    ],
  },
  {
    code: "TUG",
    name: "TUG",
    category: "Mobility",
    fields: [
      { key: "value", label: "수행시간", kind: "number", target: "raw", unit: "초", min: 3, max: 60, step: "0.01", required: true },
      DEVICE,
      NOTE,
    ],
  },
  {
    code: "SPPB_BALANCE",
    name: "SPPB 균형검사",
    category: "Balance",
    note: "자세별 유지시간(최대 10초)으로 0–4점을 자동 계산합니다. 앞 단계를 10초 유지하지 못하면 다음 단계는 비워 두세요.",
    fields: [
      { key: "side_by_side_sec", label: "나란히 서기", kind: "number", target: "raw", unit: "초", min: 0, max: 10, step: "0.01", required: true },
      { key: "semi_tandem_sec", label: "반 일렬 서기", kind: "number", target: "raw", unit: "초", min: 0, max: 10, step: "0.01" },
      { key: "tandem_sec", label: "일렬 서기", kind: "number", target: "raw", unit: "초", min: 0, max: 10, step: "0.01" },
      NOTE,
    ],
  },
  {
    code: "DUAL_TASK",
    name: "이중과제 보행 및 인지과제",
    category: "Motor-Cognitive",
    note: "일반 보행속도(4m)와 같은 거리·보조기 조건으로 측정해야 Motor DTC가 계산됩니다. 인지과제는 단일·이중 조건 모두 입력합니다.",
    fields: [
      { key: "distance_m", label: "이중과제 보행 거리", kind: "number", target: "raw", unit: "m", min: 2, max: 10, step: "0.1", defaultValue: "4", required: true },
      { key: "time_sec", label: "이중과제 보행 시간", kind: "number", target: "raw", unit: "초", min: 1, max: 90, step: "0.01", required: true },
      {
        key: "task_type",
        label: "인지과제 종류",
        kind: "select",
        target: "raw",
        options: [
          ["serial_subtraction", "연속 빼기"],
          ["verbal_fluency", "범주 단어 말하기"],
          ["backward_spelling", "거꾸로 말하기"],
          ["other", "기타"],
        ],
        defaultValue: "serial_subtraction",
      },
      { key: "single_correct", label: "단일 인지과제 정답 수", kind: "number", target: "raw", unit: "개", min: 0, max: 200, step: "1" },
      { key: "single_errors", label: "단일 인지과제 오답 수", kind: "number", target: "raw", unit: "개", min: 0, max: 200, step: "1" },
      { key: "single_time_sec", label: "단일 인지과제 수행시간", kind: "number", target: "raw", unit: "초", min: 1, max: 300, step: "0.1" },
      { key: "dual_correct", label: "이중과제 중 정답 수", kind: "number", target: "raw", unit: "개", min: 0, max: 200, step: "1" },
      { key: "dual_errors", label: "이중과제 중 오답 수", kind: "number", target: "raw", unit: "개", min: 0, max: 200, step: "1" },
      { key: "dual_time_sec", label: "이중과제 인지 수행시간", kind: "number", target: "raw", unit: "초", min: 1, max: 300, step: "0.1", hint: "보통 이중과제 보행 시간과 같음" },
      DEVICE,
    ],
  },
];

export interface ParsedItem {
  code: AssessmentCode;
  status: ResultStatus;
  raw: Record<string, unknown>;
  protocol: Record<string, unknown>;
}

const STATUSES: ResultStatus[] = ["completed", "stopped", "not_done", "retest_needed"];

/** 폼 이름 규칙: `${code}__include`, `${code}__status`, `${code}__${field}` */
export function parseAssessmentItems(fd: FormData): { items: ParsedItem[]; errors: string[] } {
  const items: ParsedItem[] = [];
  const errors: string[] = [];
  for (const def of ITEM_DEFS) {
    if (fd.get(`${def.code}__include`) !== "on") continue;
    const statusRaw = String(fd.get(`${def.code}__status`) ?? "completed");
    const status = (STATUSES.includes(statusRaw as ResultStatus) ? statusRaw : "completed") as ResultStatus;
    const raw: Record<string, unknown> = {};
    const protocol: Record<string, unknown> = {};
    for (const f of def.fields) {
      const v = fd.get(`${def.code}__${f.key}`);
      let val: unknown = null;
      if (f.kind === "checkbox") val = v === "on";
      else if (f.kind === "number") {
        const s = typeof v === "string" ? v.trim() : "";
        if (s !== "") {
          const n = Number(s);
          if (!Number.isFinite(n)) errors.push(`${def.name} ${f.label}: 숫자를 입력하세요.`);
          else if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max))
            errors.push(`${def.name} ${f.label}: 입력 범위(${f.min}–${f.max}${f.unit ?? ""})를 벗어났습니다.`);
          else val = n;
        } else if (status === "completed" && f.required) {
          errors.push(`${def.name} ${f.label}을(를) 입력하세요. 측정하지 않았다면 상태를 '미실시'로 선택하세요.`);
        }
      } else {
        const s = typeof v === "string" ? v.trim().slice(0, 300) : "";
        val = s === "" ? null : s;
      }
      if (val === null) continue;
      (f.target === "raw" ? raw : protocol)[f.key] = val;
    }
    if (def.code === "MOCA") errors.push(...checkMoca(fd, status, raw, protocol));
    items.push({ code: def.code, status, raw, protocol });
  }
  if (!items.length) errors.push("평가 항목을 하나 이상 선택하세요.");
  return { items, errors };
}

/**
 * MoCA 추가 검증
 *  - 영역별 점수를 모두 입력했으면 총점 = 합계 (+교육 보정 1점, 최대 30)
 *  - 평가지 사진 OCR로 채운 값은 담당자가 사진과 대조해 확인해야 저장한다
 */
function checkMoca(fd: FormData, status: ResultStatus, raw: Record<string, unknown>, protocol: Record<string, unknown>): string[] {
  const errors: string[] = [];
  if (fd.get("MOCA__input_method") === "ocr") {
    protocol.input_method = "ocr";
    if (fd.get("MOCA__ocr_confirmed") !== "on") {
      errors.push("MoCA: 평가지 사진에서 읽은 값을 사진과 대조해 확인한 뒤 '확인했습니다'에 체크하세요.");
    } else protocol.ocr_confirmed = true;
  }
  if (status !== "completed") return errors;
  const scores = Object.fromEntries(MOCA_DOMAINS.map((d) => [d.key, typeof raw[d.key] === "number" ? (raw[d.key] as number) : null]));
  const sum = mocaDomainSum(scores);
  const total = typeof raw.value === "number" ? raw.value : null;
  if (sum !== null && total !== null) {
    const expected = mocaExpectedTotal(sum, protocol.education_adjusted === true);
    if (total !== expected) {
      errors.push(
        `MoCA: 영역별 점수 합계는 ${sum}점${protocol.education_adjusted === true ? " (+교육 보정 1점)" : ""}인데 총점이 ${total}점입니다. 평가지를 다시 확인하세요.`,
      );
    }
  }
  return errors;
}

export function isAssessmentCode(c: string): c is AssessmentCode {
  return (ASSESSMENT_CODES as readonly string[]).includes(c);
}
