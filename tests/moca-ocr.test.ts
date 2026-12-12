import { describe, expect, it } from "vitest";
import { extractScorePairs, mocaDomainSum, mocaExpectedTotal, parseMocaOcr, parseMocaOcrColumn, parseMocaOcrText, readScoreToken, type OcrWord } from "@/lib/moca";

describe("MoCA OCR 텍스트 해석", () => {
  it("영역별 칸이 하나씩인 양식", () => {
    const text = `
      시공간/집행기능  [ ] [ ] [ ]  4/5
      이름대기  2/3
      주의력  5/6
      언어  2/3
      추상력  1/2
      지연회상  3/5
      지남력  6/6
      총점  24/30  교육년수 6년 이하 +1`;
    const r = parseMocaOcrText(text);
    expect(r.scores).toEqual({ visuospatial: 4, naming: 2, attention: 5, language: 2, abstraction: 1, delayed_recall: 3, orientation: 6 });
    expect(r.total).toBe(23 + 1);
    expect(r.consistent).toBe(true); // 합계 23 + 교육 보정 1
    expect(r.warnings).toEqual([]);
  });

  it("주의력(2+1+3)·언어(2+1) 칸이 나뉜 양식", () => {
    const text = "5/5 3/3 2/2 1/1 2/3 1/2 0/1 2/2 4/5 5/6 TOTAL 25/30";
    const r = parseMocaOcrText(text);
    expect(r.scores.attention).toBe(5);
    expect(r.scores.language).toBe(1);
    expect(r.scores.orientation).toBe(5);
    expect(r.total).toBe(25);
    expect(r.consistent).toBe(true);
  });

  it("손글씨 오인 글자(O→0, l→1, S→5)와 칸 앞 밑줄을 보정한다", () => {
    const pairs = extractScorePairs("O/5  l/3  _S_/6  __/2");
    expect(pairs.map((p) => p.score)).toEqual([0, 1, 5, null]);
    expect(pairs.map((p) => p.max)).toEqual([5, 3, 6, 2]);
  });

  it("만점보다 큰 값은 마지막 자리만 보거나 읽지 못함으로 둔다", () => {
    const pairs = extractScorePairs("14/5 9/6");
    expect(pairs[0].score).toBe(4);
    expect(pairs[1].score).toBeNull();
  });

  it("빠진 칸이 있어도 다른 영역을 밀리지 않게 맞춘다", () => {
    // 이름대기(/3) 칸을 못 읽은 경우
    const r = parseMocaOcrText("4/5 5/6 2/3 1/2 3/5 6/6 22/30");
    expect(r.scores.visuospatial).toBe(4);
    expect(r.scores.attention).toBe(5);
    expect(r.scores.language).toBe(2);
    expect(r.scores.delayed_recall).toBe(3);
    expect(r.scores.orientation).toBe(6);
    // 이름대기 칸이 없으므로 null, 경고 표시
    expect(r.scores.naming).toBeNull();
    expect(r.warnings.some((w) => w.includes("이름대기"))).toBe(true);
    expect(r.consistent).toBeNull();
  });

  it("영역 합계와 총점이 다르면 경고한다", () => {
    const r = parseMocaOcrText("4/5 2/3 5/6 2/3 1/2 3/5 6/6 28/30");
    expect(r.consistent).toBe(false);
    expect(r.warnings.some((w) => w.includes("맞지 않습니다"))).toBe(true);
  });

  it("날짜 같은 잡음은 건너뛴다", () => {
    const r = parseMocaOcrText("검사일 2026/12/12  4/5 2/3 5/6 2/3 1/2 3/5 6/6 23/30");
    expect(r.scores.visuospatial).toBe(4);
    expect(r.total).toBe(23);
    expect(r.consistent).toBe(true);
  });

  it("합계·기대 총점 계산", () => {
    expect(mocaDomainSum({ visuospatial: 5, naming: 3, attention: 6, language: 3, abstraction: 2, delayed_recall: 5, orientation: 6 })).toBe(30);
    expect(mocaDomainSum({ visuospatial: 5 })).toBeNull();
    expect(mocaExpectedTotal(30, true)).toBe(30);
    expect(mocaExpectedTotal(22, true)).toBe(23);
  });
});

describe("빗금이 깨진 점수 칸 읽기", () => {
  it("빗금 누락·7/1 오인을 만점으로 해석한다", () => {
    expect(readScoreToken("4/5", 5)).toBe(4);
    expect(readScoreToken("45", 5)).toBe(4);
    expect(readScoreToken("As", 5)).toBe(4); // A→4, s→5
    expect(readScoreToken("273", 3)).toBe(2);
    expect(readScoreToken("172", 2)).toBe(1);
    expect(readScoreToken("24730", 30)).toBe(24);
    expect(readScoreToken("/3", 3)).toBeNull(); // 빈칸
    expect(readScoreToken("273", 5)).toBeUndefined(); // 만점 5 칸이 아님
    expect(readScoreToken("(rs", 6)).toBeUndefined();
  });

  it("오른쪽 점수 열을 위치로 읽는다 (실제 OCR 출력 예: 손글씨 숫자 + 인쇄된 /만점)", () => {
    const row = (text: string, i: number, x0 = 1005) => ({ text, x0, y0: 140 + i * 110, x1: x0 + 50, y1: 175 + i * 110 });
    const words: OcrWord[] = [
      { text: "시공간/집행기능", x0: 60, y0: 140, x1: 200, y1: 165 },
      { text: "바로/거꾸로", x0: 300, y0: 360, x1: 420, y1: 385 },
      row("45", 0),
      row("33", 1),
      row("5/6", 2),
      row("273", 3),
      row("172", 4),
      row("3/5", 5),
      row("(Crs", 6),
      row("24730", 7, 962),
    ];
    const r = parseMocaOcrColumn(words, 1100);
    expect(r.scores).toEqual({ visuospatial: 4, naming: 3, attention: 5, language: 2, abstraction: 1, delayed_recall: 3, orientation: null });
    expect(r.total).toBe(24);
    expect(r.warnings.some((w) => w.includes("지남력"))).toBe(true);
  });

  it("손글씨 숫자와 /만점이 따로 잡힌 칸을 한 줄로 합친다", () => {
    const words: OcrWord[] = [
      { text: "4", x0: 1000, y0: 100, x1: 1030, y1: 140 },
      { text: "/5", x0: 1032, y0: 112, x1: 1060, y1: 138 },
    ];
    const r = parseMocaOcrColumn(words, 1100);
    expect(r.scores.visuospatial).toBe(4);
  });

  it("두 방법 중 더 많이 읽은 결과를 고른다", () => {
    const words: OcrWord[] = ["45", "33", "5/6", "273", "172", "3/5", "6/6", "24730"].map((t, i) => ({ text: t, x0: 1000, y0: i * 100, x1: 1050, y1: i * 100 + 30 }));
    const r = parseMocaOcr({ text: "45 33 5/6 273 172 3/5 6/6 24730", words, pageWidth: 1100 });
    expect(r.method).toBe("column");
    expect(r.total).toBe(24);
    expect(r.consistent).toBe(true); // 4+3+5+2+1+3+6 = 24
  });
});
