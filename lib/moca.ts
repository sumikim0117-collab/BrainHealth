/**
 * MoCA 영역 정의와 평가지 OCR 텍스트 해석 (브라우저·서버 공용, 순수 함수).
 *
 * 평가지 오른쪽의 점수 칸은 "점수/만점" 형태다 (예: "4/5", "__/3").
 * OCR 결과에서 이 쌍을 읽는 순서대로 모은 뒤, 영역 순서와 만점 구성에 맞춰 정렬(alignment)한다.
 * 손글씨 인식이 틀릴 수 있으므로 결과는 반드시 담당자가 사진과 대조해 확인한다.
 */

export interface MocaDomain {
  key: string;
  label: string;
  max: number;
  /** 평가지에서 이 영역의 점수 칸 만점 구성. 칸이 나뉜 양식도 받아들인다 (예: 주의력 2+1+3). */
  layouts: number[][];
}

export const MOCA_DOMAINS: MocaDomain[] = [
  { key: "visuospatial", label: "시공간·집행기능", max: 5, layouts: [[5]] },
  { key: "naming", label: "이름대기", max: 3, layouts: [[3]] },
  { key: "attention", label: "주의력", max: 6, layouts: [[6], [2, 1, 3]] },
  { key: "language", label: "언어", max: 3, layouts: [[3], [2, 1]] },
  { key: "abstraction", label: "추상력", max: 2, layouts: [[2]] },
  { key: "delayed_recall", label: "지연회상", max: 5, layouts: [[5]] },
  { key: "orientation", label: "지남력", max: 6, layouts: [[6]] },
];

export const MOCA_TOTAL_MAX = 30;

export type MocaScores = Record<string, number | null>;

/** 영역 점수가 모두 있으면 합계 */
export function mocaDomainSum(scores: MocaScores): number | null {
  let sum = 0;
  for (const d of MOCA_DOMAINS) {
    const v = scores[d.key];
    if (v === null || v === undefined) return null;
    sum += v;
  }
  return sum;
}

/** 영역 합계(+교육 보정 1점)로 기대되는 총점 */
export function mocaExpectedTotal(domainSum: number, educationAdjusted: boolean): number {
  return Math.min(MOCA_TOTAL_MAX, domainSum + (educationAdjusted ? 1 : 0));
}

export interface ScorePair {
  /** 읽지 못했거나 만점보다 크면 null */
  score: number | null;
  max: number;
  /** OCR 원문 조각 (확인용) */
  text: string;
}

/** OCR 단어와 위치 (Tesseract word bbox) */
export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface MocaOcrResult {
  scores: MocaScores;
  total: number | null;
  /** 영역별로 사용한 OCR 조각 */
  evidence: Record<string, string>;
  /** 결과를 만든 방법: "slash" = 텍스트의 점수/만점 패턴, "column" = 오른쪽 점수 열 */
  method: "slash" | "column";
  /** 영역 합계와 총점이 모두 있을 때 일치 여부 (교육 보정 1점 차이는 일치로 본다) */
  consistent: boolean | null;
  warnings: string[];
}

const DENOMS = new Set([1, 2, 3, 5, 6, 30]);

/** 손글씨 숫자에서 자주 틀리는 글자 보정 */
function digitize(s: string): string {
  return s
    .replace(/[Oo°DQ]/g, "0")
    .replace(/[Il|!\]\[]/g, "1")
    .replace(/[Ss$]/g, "5")
    .replace(/[Zz]/g, "2")
    .replace(/[Aa]/g, "4")
    .replace(/[Bb]/g, "8")
    .replace(/[g]/g, "9")
    .replace(/[⁄∕\\]/g, "/");
}

/** OCR 텍스트에서 "점수/만점" 쌍을 읽는 순서대로 찾는다 */
export function extractScorePairs(text: string): ScorePair[] {
  const pairs: ScorePair[] = [];
  // 점수: 숫자(또는 숫자로 오인되는 글자) 0–2자, 또는 빈칸(밑줄·괄호). 만점: 30 또는 1–6.
  const re = /([0-9OoIlSsZzBbgAa|!$°\]\[]{0,2})[\s_.)\]]*[/⁄∕][\s_]*(30|3O|[1-6])(?![0-9])/g;
  for (const m of text.matchAll(re)) {
    const max = Number(digitize(m[2]));
    if (!DENOMS.has(max)) continue;
    const raw = digitize(m[1]).replace(/[^0-9]/g, "");
    let score: number | null = raw === "" ? null : Number(raw);
    if (score !== null && score > max) {
      // "15/5" 처럼 앞 글자가 붙어 읽힌 경우 마지막 자리만 본다
      const last = Number(raw.slice(-1));
      score = raw.length > 1 && last <= max ? last : null;
    }
    pairs.push({ score, max, text: m[0].trim() });
  }
  return pairs;
}

/**
 * 점수 칸 하나(빗금이 빠지거나 7·1로 오인될 수 있음)를 만점 max 칸으로 읽는다.
 *  "4/5" → 4, "45" → 4, "273" (2/3) → 2, "24730" (24/30) → 24, "/3"·"3" (빈칸) → null
 * max 칸으로 볼 수 없으면 undefined.
 */
export function readScoreToken(token: string, max: number): number | null | undefined {
  const t = digitize(token).replace(/[^0-9/]/g, "");
  const ms = String(max);
  if (t.includes("/")) {
    const [a, b] = t.split("/");
    if (b !== ms) return undefined;
    if (a === "") return null;
    const v = Number(a);
    return v <= max ? v : undefined;
  }
  if (!t.endsWith(ms)) return undefined;
  let p = t.slice(0, -ms.length);
  if (p === "") return null;
  if (Number(p) > max && /[71]$/.test(p)) p = p.slice(0, -1); // 빗금을 7·1로 읽은 경우
  if (p === "" || p.length > 2) return undefined;
  const v = Number(p);
  return v <= max ? v : undefined;
}

// ---------------------------------------------------------------------
// 정렬: 칸 후보(token)들을 영역 순서(+총점)에 맞춘다
// ---------------------------------------------------------------------
const SLOTS: { key: string; label: string; layouts: number[][] }[] = [
  ...MOCA_DOMAINS,
  { key: "total", label: "총점", layouts: [[MOCA_TOTAL_MAX]] },
];

/**
 * 동적계획법으로 순서를 지키며 맞춘 칸 수를 최대화한다. 잡음 후보는 건너뛰고 못 찾은 영역은 null.
 * read(i, max): i번째 후보를 만점 max 칸으로 읽은 값 (null = 칸은 맞지만 점수를 못 읽음, undefined = 맞지 않음)
 */
function align(n: number, read: (i: number, max: number) => number | null | undefined, textOf: (i: number) => string, method: MocaOcrResult["method"]): MocaOcrResult {
  const S = SLOTS.length;
  type Step = { kind: "skipToken" } | { kind: "skipSlot" } | { kind: "match"; len: number };
  const memo = new Map<number, { val: number; step: Step | null }>();
  const best = (i: number, s: number): { val: number; step: Step | null } => {
    if (s === S || i === n) return { val: 0, step: null };
    const k = i * 16 + s;
    const hit = memo.get(k);
    if (hit) return hit;
    let res: { val: number; step: Step | null } = { val: best(i + 1, s).val, step: { kind: "skipToken" } };
    const ss = best(i, s + 1).val;
    if (ss > res.val) res = { val: ss, step: { kind: "skipSlot" } };
    for (const layout of SLOTS[s].layouts) {
      if (i + layout.length > n) continue;
      const vals = layout.map((m, j) => read(i + j, m));
      if (vals.some((v) => v === undefined)) continue;
      // 점수까지 읽은 칸을 빈칸보다 조금 더 높게 친다
      const v = 1 + vals.filter((x) => x !== null).length * 0.01 + best(i + layout.length, s + 1).val;
      // 동점이면 건너뛰기보다 지금 영역에 맞춘다 (앞 영역 우선)
      if (v >= res.val) res = { val: v, step: { kind: "match", len: layout.length } };
    }
    memo.set(k, res);
    return res;
  };

  const scores: MocaScores = Object.fromEntries(MOCA_DOMAINS.map((d) => [d.key, null]));
  let total: number | null = null;
  const evidence: Record<string, string> = {};
  const warnings: string[] = [];
  let i = 0;
  let s = 0;
  while (i < n && s < S) {
    const { step } = best(i, s);
    if (!step) break;
    if (step.kind === "skipToken") i++;
    else if (step.kind === "skipSlot") s++;
    else {
      const slot = SLOTS[s];
      const layout = slot.layouts.find((l) => l.length === step.len && l.every((m, j) => read(i + j, m) !== undefined))!;
      const vals = layout.map((m, j) => read(i + j, m) as number | null);
      const value = vals.every((v) => v !== null) ? vals.reduce((a, v) => a + (v as number), 0) : null;
      evidence[slot.key] = layout.map((_, j) => textOf(i + j)).join(" + ");
      if (slot.key === "total") total = value;
      else scores[slot.key] = value;
      if (value === null) warnings.push(`${slot.label}: 점수를 읽지 못했습니다.`);
      i += step.len;
      s++;
    }
  }
  for (const slot of SLOTS) if (!(slot.key in evidence)) warnings.push(`${slot.label}: 평가지에서 점수 칸을 찾지 못했습니다.`);

  const sum = mocaDomainSum(scores);
  const consistent = sum === null || total === null ? null : total === mocaExpectedTotal(sum, false) || total === mocaExpectedTotal(sum, true);
  if (consistent === false) warnings.push(`영역 합계(${sum}점)와 총점(${total}점)이 맞지 않습니다. 사진과 대조해 고쳐 주세요.`);
  return { scores, total, evidence, method, consistent, warnings };
}

/** 방법 1: 텍스트에서 "점수/만점" 패턴을 찾아 맞춘다 (빗금이 잘 읽힌 경우) */
export function parseMocaOcrText(text: string): MocaOcrResult {
  const pairs = extractScorePairs(text);
  return align(
    pairs.length,
    (i, max) => (pairs[i].max === max ? pairs[i].score : undefined),
    (i) => pairs[i].text,
    "slash",
  );
}

/**
 * 방법 2: 평가지 오른쪽 점수 열을 위에서 아래로 읽어 맞춘다.
 * 손글씨 숫자와 인쇄된 "/만점"이 섞이면 빗금이 빠지거나 7·1로 읽히는 경우가 많아, 칸 위치와 만점 순서로 해석한다.
 */
export function parseMocaOcrColumn(words: OcrWord[], pageWidth: number): MocaOcrResult {
  // 오른쪽 40% 안의 단어를 줄 단위로 묶는다 (손글씨 숫자와 "/5"가 따로 잡히는 경우)
  const right = words.filter((w) => w.text.trim() && w.x0 >= pageWidth * 0.6).sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const lines: OcrWord[][] = [];
  for (const w of right) {
    const cy = (w.y0 + w.y1) / 2;
    const line = lines.find((l) => {
      const ref = l[0];
      return Math.abs(cy - (ref.y0 + ref.y1) / 2) < Math.max(ref.y1 - ref.y0, w.y1 - w.y0) * 0.6;
    });
    if (line) line.push(w);
    else lines.push([w]);
  }
  const tokens = lines.map((l) =>
    l
      .sort((a, b) => a.x0 - b.x0)
      .map((w) => w.text.trim())
      .join(""),
  );
  return align(
    tokens.length,
    (i, max) => readScoreToken(tokens[i], max),
    (i) => tokens[i],
    "column",
  );
}

const matched = (r: MocaOcrResult) => MOCA_DOMAINS.filter((d) => r.scores[d.key] !== null).length + (r.total !== null ? 1 : 0);

/** 두 방법 중 더 많이 읽은 결과 (같으면 합계·총점이 맞는 쪽) */
export function parseMocaOcr(input: { text: string; words?: OcrWord[]; pageWidth?: number }): MocaOcrResult {
  const candidates = [parseMocaOcrText(input.text)];
  if (input.words?.length && input.pageWidth) candidates.push(parseMocaOcrColumn(input.words, input.pageWidth));
  const rank = (r: MocaOcrResult) => matched(r) * 10 + (r.consistent === true ? 5 : r.consistent === false ? -5 : 0);
  return candidates.reduce((a, b) => (rank(b) > rank(a) ? b : a));
}

export function mocaMatchedCount(r: MocaOcrResult): number {
  return matched(r);
}
