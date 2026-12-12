/**
 * 통계 검증값 테스트. 기대값은 R 4.x 결과 기준:
 *   qt(0.975, 4) = 2.776445, qt(0.975, 10) = 2.228139, qt(0.975, 29) = 2.04523
 *   t.test(post, pre, paired=TRUE) / wilcox.test(post, pre, paired=TRUE)
 */
import { describe, expect, it } from "vitest";
import { normalCdf, pairedAnalysis, tCdf, tQuantile, wilcoxonSignedRank, sampleSd } from "@/lib/engines/stats";

describe("분포 함수", () => {
  it("t 분위수", () => {
    expect(tQuantile(0.975, 4)).toBeCloseTo(2.776445, 5);
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.228139, 5);
    expect(tQuantile(0.975, 29)).toBeCloseTo(2.04523, 4);
  });
  it("t 누적분포", () => {
    expect(tCdf(2.228139, 10)).toBeCloseTo(0.975, 6);
    expect(tCdf(0, 7)).toBeCloseTo(0.5, 10);
    expect(2 * (1 - tCdf(3.5, 4))).toBeCloseTo(0.02490, 4);
  });
  it("정규 누적분포", () => {
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
  });
});

describe("대응표본 분석", () => {
  const pre = [1, 2, 3, 4, 5];
  const post = [2, 4, 5, 4, 7]; // 차이 1,2,2,0,2

  it("dz, t, p, 95% CI", () => {
    const r = pairedAnalysis(pre, post, 1);
    expect(r.n).toBe(5);
    expect(r.mean_change).toBeCloseTo(1.4, 10);
    expect(r.sd_improvement).toBeCloseTo(Math.sqrt(0.8), 10);
    expect(r.dz).toBeCloseTo(1.4 / Math.sqrt(0.8), 8); // 1.565248
    expect(r.t).toBeCloseTo(3.5, 8);
    expect(r.df).toBe(4);
    expect(r.p_ttest).toBeCloseTo(0.0249, 4);
    expect(r.ci95![0]).toBeCloseTo(0.2894, 4);
    expect(r.ci95![1]).toBeCloseTo(2.5106, 4);
  });

  it("낮을수록 양호한 지표는 방향을 뒤집어 dz가 양수면 개선", () => {
    const tugPre = [12, 11, 13, 10.5];
    const tugPost = [11, 10.2, 12.1, 10.4];
    const r = pairedAnalysis(tugPre, tugPost, -1);
    expect(r.mean_change!).toBeLessThan(0);
    expect(r.dz!).toBeGreaterThan(0);
  });

  it("표본 부족·표준편차 0이면 계산 불가", () => {
    expect(pairedAnalysis([1, 2], [2, 3], 1).dz).toBeNull();
    const same = pairedAnalysis([1, 2, 3], [2, 3, 4], 1);
    expect(same.dz).toBeNull();
    expect(same.unavailable_reason).toContain("표준편차");
  });
});

describe("Wilcoxon signed-rank", () => {
  it("동점·0 차이가 있으면 정규근사 + 연속성 보정 (R 결과 V=10, p=0.08897)", () => {
    const r = wilcoxonSignedRank([1, 2, 2, 0, 2]);
    expect(r.method).toBe("normal");
    expect(r.v).toBe(10);
    expect(r.p!).toBeCloseTo(0.08897, 4);
  });
  it("동점이 없으면 정확검정 (모두 양수 n=5 → p=0.0625)", () => {
    const r = wilcoxonSignedRank([1, 2, 3, 4, 5]);
    expect(r.method).toBe("exact");
    expect(r.v).toBe(15);
    expect(r.p).toBeCloseTo(0.0625, 10);
  });
  it("정확검정 혼합 부호 (R: V=11, p=0.4375)", () => {
    // 차이 -1, 2, -3, 4, 5 의 절대값 순위 1..5, 양의 순위합 = 2+4+5 = 11 → P(V≥11)=7/32, 양측 0.4375
    const r = wilcoxonSignedRank([-1, 2, -3, 4, 5]);
    expect(r.v).toBe(11);
    expect(r.p).toBeCloseTo(0.4375, 10);
  });
});

describe("기술통계", () => {
  it("표본 표준편차", () => {
    expect(sampleSd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.13809, 5);
  });
});
