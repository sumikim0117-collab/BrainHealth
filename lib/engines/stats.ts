/**
 * 통계 엔진 (MODULE 08, STA-001~010)
 * 외부 통계 라이브러리 없이 구현하고, 결과는 tests/golden 에서 R 기준값과 대조한다.
 *
 * D_i = direction × (post_i − pre_i)
 * dz  = mean(D_i) / sample_sd(D_i)
 * - 비교집단 없는 사전·사후 분석은 "관찰된 변화"이며 인과적 효과로 해석하지 않는다.
 */

export const DEFAULT_MIN_PAIRS = 3; // 통계 전문가 확정 전 잠정값 (개발계획서 11장 #9)

export function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** 표본 표준편차 (n−1) */
export function sampleSd(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface Descriptive {
  n: number;
  mean: number | null;
  sd: number | null;
  median: number | null;
}

export function describe(xs: number[]): Descriptive {
  if (!xs.length) return { n: 0, mean: null, sd: null, median: null };
  return { n: xs.length, mean: mean(xs), sd: xs.length > 1 ? sampleSd(xs) : null, median: median(xs) };
}

// ---------------------------------------------------------------------
// 분포 함수
// ---------------------------------------------------------------------
function lnGamma(x: number): number {
  // Lanczos 근사 (g=7, n=9)
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 300;
  const EPS = 3e-16;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** 정규화 불완전 베타 함수 I_x(a, b) */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Student t 누적분포 P(T ≤ t) */
export function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const tail = 0.5 * incompleteBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

/** Student t 분위수 (이분법) */
export function tQuantile(p: number, df: number): number {
  if (p <= 0 || p >= 1) throw new RangeError("p must be in (0,1)");
  let lo = -1000;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 표준정규 누적분포 (erfc 기반, 상대오차 < 1.2e-7) */
export function normalCdf(z: number): number {
  const x = -z / Math.SQRT2;
  const t = 1 / (1 + 0.5 * Math.abs(x));
  const y =
    t *
    Math.exp(
      -x * x -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  const erfc = x >= 0 ? y : 2 - y;
  return 0.5 * erfc;
}

// ---------------------------------------------------------------------
// Wilcoxon signed-rank (R wilcox.test(paired=TRUE) 과 같은 규칙)
// ---------------------------------------------------------------------
export interface WilcoxonResult {
  n: number; // 0 차이를 제외한 쌍 수
  v: number; // 양의 순위합
  p: number | null;
  method: "exact" | "normal" | "insufficient";
}

/** 1..n 순위의 부호 조합에서 순위합 분포 (경우의 수) */
function signedRankCounts(n: number): number[] {
  const max = (n * (n + 1)) / 2;
  let counts = new Array(max + 1).fill(0);
  counts[0] = 1;
  for (let k = 1; k <= n; k++) {
    const next = counts.slice();
    for (let s = k; s <= max; s++) next[s] += counts[s - k];
    counts = next;
  }
  return counts;
}

export function wilcoxonSignedRank(diffs: number[]): WilcoxonResult {
  const nz = diffs.filter((d) => d !== 0);
  const n = nz.length;
  if (n === 0) return { n, v: 0, p: null, method: "insufficient" };

  const abs = nz.map((d, i) => ({ a: Math.abs(d), i }));
  abs.sort((x, y) => x.a - y.a);
  const ranks = new Array<number>(n);
  const tieSizes: number[] = [];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && abs[j + 1].a === abs[i].a) j++;
    const r = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranks[abs[k].i] = r;
    tieSizes.push(j - i + 1);
    i = j + 1;
  }
  const v = nz.reduce((acc, d, i) => (d > 0 ? acc + ranks[i] : acc), 0);
  const hasTies = tieSizes.some((t) => t > 1);
  const hadZeros = nz.length !== diffs.length;

  if (n < 50 && !hasTies && !hadZeros) {
    const counts = signedRankCounts(n);
    const total = 2 ** n;
    const cdf = (x: number) => {
      let s = 0;
      for (let k = 0; k <= Math.min(x, counts.length - 1); k++) s += counts[k];
      return s / total;
    };
    const p = v > (n * (n + 1)) / 4 ? 1 - cdf(v - 1) : cdf(v);
    return { n, v, p: Math.min(1, 2 * p), method: "exact" };
  }

  const mu = (n * (n + 1)) / 4;
  const tieAdj = tieSizes.reduce((a, t) => a + (t ** 3 - t), 0) / 48;
  const sigma = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieAdj);
  if (sigma === 0) return { n, v, p: null, method: "insufficient" };
  const z = (v - mu - 0.5 * Math.sign(v - mu)) / sigma;
  const p = 2 * Math.min(normalCdf(z), 1 - normalCdf(z));
  return { n, v, p: Math.min(1, p), method: "normal" };
}

// ---------------------------------------------------------------------
// 대응표본 분석 (STA-002, 004, 005, 006, 007)
// ---------------------------------------------------------------------
export interface PairedResult {
  n: number;
  pre: Descriptive;
  post: Descriptive;
  /** 원 단위 평균 변화 (post − pre) */
  mean_change: number | null;
  /** 원 단위 평균 변화의 95% 신뢰구간 */
  ci95: [number, number] | null;
  /** 개선 방향으로 맞춘 변화량 D_i의 평균·표준편차 */
  mean_improvement: number | null;
  sd_improvement: number | null;
  dz: number | null;
  t: number | null;
  df: number | null;
  p_ttest: number | null;
  wilcoxon: WilcoxonResult | null;
  /** 계산 불가 사유 */
  unavailable_reason: string | null;
}

export function pairedAnalysis(
  pre: number[],
  post: number[],
  direction: 1 | -1,
  minPairs: number = DEFAULT_MIN_PAIRS,
): PairedResult {
  if (pre.length !== post.length) throw new Error("pre/post length mismatch");
  const n = pre.length;
  const base: PairedResult = {
    n,
    pre: describe(pre),
    post: describe(post),
    mean_change: n ? mean(post) - mean(pre) : null,
    ci95: null,
    mean_improvement: null,
    sd_improvement: null,
    dz: null,
    t: null,
    df: null,
    p_ttest: null,
    wilcoxon: null,
    unavailable_reason: null,
  };
  if (n < minPairs) return { ...base, unavailable_reason: `유효 대응표본이 ${minPairs}쌍 미만입니다 (n=${n}).` };

  const raw = post.map((p, i) => p - pre[i]);
  const d = raw.map((x) => direction * x);
  const md = mean(d);
  const sd = sampleSd(d);
  const df = n - 1;
  const wilcoxon = wilcoxonSignedRank(d);

  if (!(sd > 0)) {
    return {
      ...base,
      mean_improvement: md,
      sd_improvement: sd,
      wilcoxon,
      unavailable_reason: "변화량의 표준편차가 0이어서 효과크기를 계산할 수 없습니다.",
    };
  }
  const se = sd / Math.sqrt(n);
  const t = md / se;
  const p = 2 * (1 - tCdf(Math.abs(t), df));
  const q = tQuantile(0.975, df);
  const mc = mean(raw);

  return {
    ...base,
    mean_change: mc,
    ci95: [mc - q * se, mc + q * se],
    mean_improvement: md,
    sd_improvement: sd,
    dz: md / sd,
    t,
    df,
    p_ttest: p,
    wilcoxon,
  };
}

/** 관례적 해석 참고값 (임상적 의미를 보장하지 않음) */
export function interpretDz(dz: number | null): string {
  if (dz === null) return "계산 불가";
  const a = Math.abs(dz);
  const size = a < 0.2 ? "매우 작음" : a < 0.5 ? "작음" : a < 0.8 ? "중간" : "큼";
  return `${size}${dz < 0 ? " (악화 방향)" : ""}`;
}
