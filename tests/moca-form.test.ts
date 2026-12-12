import { describe, expect, it } from "vitest";
import { parseAssessmentItems } from "@/lib/assessment-form";

function form(values: Record<string, string>) {
  const fd = new FormData();
  fd.set("MOCA__include", "on");
  fd.set("MOCA__status", "completed");
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}
const domains = { MOCA__visuospatial: "4", MOCA__naming: "3", MOCA__attention: "5", MOCA__language: "2", MOCA__abstraction: "1", MOCA__delayed_recall: "3", MOCA__orientation: "6" }; // 합계 24

describe("MoCA 입력 검증", () => {
  it("영역 점수를 details 로 저장한다", () => {
    const { items, errors } = parseAssessmentItems(form({ ...domains, MOCA__value: "24" }));
    expect(errors).toEqual([]);
    expect(items[0].raw).toMatchObject({ visuospatial: 4, orientation: 6, value: 24 });
  });

  it("합계와 총점이 다르면 막는다", () => {
    const { errors } = parseAssessmentItems(form({ ...domains, MOCA__value: "26" }));
    expect(errors.join()).toContain("합계는 24점");
  });

  it("교육 보정을 선택하면 합계+1을 총점으로 본다", () => {
    expect(parseAssessmentItems(form({ ...domains, MOCA__value: "25", MOCA__education_adjusted: "on" })).errors).toEqual([]);
    expect(parseAssessmentItems(form({ ...domains, MOCA__value: "25" })).errors).not.toEqual([]);
  });

  it("영역 점수를 일부만 넣으면 총점만으로 저장한다 (기존 방식)", () => {
    expect(parseAssessmentItems(form({ MOCA__visuospatial: "4", MOCA__value: "20" })).errors).toEqual([]);
  });

  it("OCR로 채운 값은 담당자 확인이 있어야 저장한다", () => {
    const noConfirm = parseAssessmentItems(form({ ...domains, MOCA__value: "24", MOCA__input_method: "ocr" }));
    expect(noConfirm.errors.join()).toContain("확인했습니다");
    const ok = parseAssessmentItems(form({ ...domains, MOCA__value: "24", MOCA__input_method: "ocr", MOCA__ocr_confirmed: "on" }));
    expect(ok.errors).toEqual([]);
    expect(ok.items[0].protocol).toMatchObject({ input_method: "ocr", ocr_confirmed: true });
  });
});
