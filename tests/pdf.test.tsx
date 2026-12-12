/**
 * PDF 생성 스모크 테스트: DB 없이 예시 데이터(명세서 3.3 가상 회원 A)로 세 문서를 만든다.
 * PDF_OUT 환경변수가 있으면 파일로 저장해 눈으로 확인할 수 있다.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { analyze, type ReferenceStandard } from "@/lib/engines/analysis";
import { pairedAnalysis } from "@/lib/engines/stats";
import { IndividualReportPdf } from "@/lib/pdf/individual-report";
import { PlanReportPdf } from "@/lib/pdf/plan-report";
import { OrgReportPdf } from "@/lib/pdf/org-report";

const out = process.env.PDF_OUT;
const save = (name: string, buf: Buffer) => out && writeFileSync(join(out, name), buf);

const std = (id: string, metric_code: string, cutoff_value: number, comparison: "lt" | "ge", sex: "M" | "F" | null = null): ReferenceStandard => ({
  id, metric_code, cutoff_value, comparison, sex, reference_version: "draft-2026.12", label: `${metric_code} 참고 기준`,
  age_min: 60, age_max: null, education_min: null, education_max: null, direction: comparison === "lt" ? 1 : -1,
  reference_type: "screening", mdc: null, mcid: null, source: null, validation_status: "draft",
});
const standards = [std("1", "GRIP", 18, "lt", "F"), std("2", "FIVE_STS", 12, "ge"), std("3", "GAIT_SPEED", 1.0, "lt"), std("4", "TUG", 13.5, "ge"), std("5", "SPPB_BALANCE", 4, "lt"), std("6", "MOCA", 23, "lt"), std("7", "MOTOR_DTC", 20, "ge")];
const metrics = { MOCA: 23, GRIP: 17, FIVE_STS: 12.8, TUG: 10.2, SPPB_BALANCE: 4, GAIT_SPEED: 1.12, DUAL_GAIT_SPEED: 0.86, MOTOR_DTC: 23.21, COG_DTC: 18.5 };
const health = { fall_history: true, fall_count_12m: 1, assistive_device: "none", pain: "무릎 가벼운 통증", restriction_tags: ["knee"], requires_medical_review: false };
const analysis = analyze({ age: 72, sex: "F", educationYears: 9, metrics, standards, health, hasSensitiveConsent: true, allowDraft: true });

const org = { id: "o", name: "가상 노인복지관", org_type: "senior_welfare", address: null, phone: null, status: "approved" as const, logo_path: null };
const member = {
  id: "m", organization_id: "o", member_no: "BH-0001", name: "회원 A", birth_date: "1954-03-02", sex: "F" as const, height_cm: 155, weight_kg: 54,
  education_years: 9, subjective_cognitive_complaint: true, status: "active" as const, registered_at: "2026-09-01", program_label: null, staff_id: null, created_at: "",
};
const ex = (id: string, name: string, subcategory: string, slot: "warmup" | "main" | "cooldown", order_no: number) => ({
  id, plan_id: "p", exercise_id: id, slot, order_no, sets: 2, repetition: 10, duration_min: null, intensity: "보통", note: null,
  exercise_library: {
    id, exercise_code: id, name, category: "MUSCLE", subcategory, assessment_mapping: [], difficulty_level: 1, position: "seated" as const,
    duration_min: null, repetition: 10, sets: 2, intensity: "보통", contraindication_tags: [], approval_status: "draft" as const,
    target_function: null, movement_type: null, cognitive_task: subcategory === "dual_task" ? "숫자 세기" : null, equipment: "의자", rest_time_sec: 30,
    safety_condition: "통증 시 중단", progression: null, regression: null, media_url: null, description: "앉은 자세에서 천천히 실시한다", evidence_source: null,
  },
});
const plan = {
  id: "p", organization_id: "o", member_id: "m", analysis_id: "a", function_type: "C", goal: "근육 집중관리 (Muscle Focus)", duration_weeks: 12, sessions_per_week: 2,
  status: "approved" as const, rule_version: "draft-2026.12", rationale: { rationale: [], warnings: [] }, uses_draft_content: true, staff_note: "무릎 통증 확인 후 진행",
  supersedes_plan_id: null, approved_by: "u", approved_at: "2026-10-01T09:00:00Z", created_at: "2026-10-01T08:00:00Z",
};
const items = [ex("CW-01", "앉아서 관절 돌리기", "warmup", "warmup", 1), ex("ML-02", "앉아서 무릎 펴기", "strength_lower", "main", 2), ex("MU-02", "공 쥐기", "strength_upper", "main", 3), ex("DT-01", "앉아서 발 구르며 숫자 세기", "dual_task", "main", 4), ex("CC-01", "앉아서 전신 스트레칭", "cooldown", "cooldown", 5)];

describe("PDF 생성", () => {
  it("개인 결과지 (A4, 한글)", async () => {
    const d = {
      org, member, results: [], assessorName: "담당자 김",
      session: { id: "s", organization_id: "o", member_id: "m", session_type: "pre" as const, baseline_session_id: null, program_id: null, assessed_at: "2026-09-15", location: "프로그램실", assessor_id: null, staff_comment: "하지 근력 관리가 필요합니다. 주 2회 프로그램 참여를 권합니다.", created_at: "" },
      analysis: { ...analysis, id: "a", session_id: "s", member_id: "m", age_at_assessment: 72, metrics, engine_version: "t", created_at: "" },
      plan: { plan, items },
    };
    const buf = await renderToBuffer(<IndividualReportPdf d={d} logo={null} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    save("individual.pdf", buf);
  });

  it("운동 프로그램", async () => {
    const buf = await renderToBuffer(<PlanReportPdf orgName={org.name} member={member} plan={plan} items={items} approverName="담당자 김" logo={null} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    save("plan.pdf", buf);
  });

  it("기관 성과보고서", async () => {
    const pre = [21.5, 19.2, 24.0, 18.4, 22.1, 20.3, 23.5, 17.9];
    const post = [23.2, 20.1, 25.5, 19.0, 23.8, 21.0, 24.1, 19.5];
    const tPre = [10.2, 11.5, 9.8, 12.4, 10.9, 9.5, 11.1, 13.0];
    const tPost = [9.3, 10.8, 9.9, 11.2, 10.1, 9.0, 10.4, 12.1];
    const mk = (metric: "GRIP" | "TUG", r: ReturnType<typeof pairedAnalysis>) => ({ metric, result: r, excluded_protocol: 0, missing: 0, by_age: [], by_baseline: [], change_reference: null, reached_mdc: null, reached_mcid: null });
    const stats = {
      program: { id: "pg", name: "2026 하반기 브레인 헬스 교실", start_date: "2026-09-01", end_date: "2026-11-30" },
      participants: 10, dropped: 1, paired_members: 8, attendance_rate: 0.87, attendance_records: 200, performance_rate: 0.92, log_records: 150, completion_rate: 0.8,
      metrics: [mk("GRIP", pairedAnalysis(pre, post, 1)), mk("TUG", pairedAnalysis(tPre, tPost, -1))],
      individuals: [], uses_draft: false, generated_at: "2026-12-05T00:00:00Z",
    };
    const buf = await renderToBuffer(<OrgReportPdf orgName={org.name} stats={stats} logo={null} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    save("org.pdf", buf);
  });
});
