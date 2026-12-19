/**
 * 데모용 가상 데이터 생성 (개발·시연 전용). 모든 이름·수치는 가상이며 실제 인물과 관계없다.
 * 사용처: scripts/seed-demo.ts (Supabase), lib/local/store.ts (LOCAL_MODE 최초 실행)
 *
 * 만드는 것:
 *  - 승인된 가상 기관 1곳, 기관 관리자·담당자 계정 각 1개
 *  - 가상 회원 10명 (동의·건강정보 포함)
 *  - 12주 프로그램 1개 (중도탈락 1명), 주 2회 출석·운동 수행 기록
 *  - 사전평가 10건, 사후평가 8건 (1명은 보조기 조건이 달라 보행 지표가 통계에서 제외되는 예시)
 *  - 회차별 분석 결과 (앱과 같은 분석 엔진 사용)
 */
import { createClient } from "@supabase/supabase-js";
import { analyze, ageAt, ENGINE_VERSION, type ReferenceStandard } from "@/lib/engines/analysis";
import { computeResult, extractMetrics, type AssessmentCode, type StoredResult } from "@/lib/engines/scoring";
import { allowDraft } from "@/lib/env";

export const DEMO_ORG_NAME = "[데모] 가상 노인복지관";
export const DEMO_ADMIN_EMAIL = "demo-admin@example.com";
export const DEMO_STAFF_EMAIL = "demo-staff@example.com";
const ORG_NAME = DEMO_ORG_NAME;
const ADMIN_EMAIL = DEMO_ADMIN_EMAIL;
const STAFF_EMAIL = DEMO_STAFF_EMAIL;
/** 타입 추론용 (호출하지 않음): scripts/seed-demo.ts 가 만드는 service_role 클라이언트와 같은 형태 */
function clientShape() {
  return createClient("", "", { auth: { persistSession: false, autoRefreshToken: false } });
}
export type DemoDb = ReturnType<typeof clientShape>;

const PROGRAM = { name: "2026 하반기 브레인 헬스 교실 (데모)", start: "2026-09-01", end: "2026-11-30" };

// 재현 가능한 의사난수 (mulberry32)
let seed = 20261205;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number, d = 1) => Math.round((a + rand() * (b - a)) * 10 ** d) / 10 ** d;

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function createAuthUser(db: DemoDb, email: string, password: string) {
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`${email} 계정 생성 실패: ${error?.message}. 이미 있다면 Supabase 대시보드에서 삭제 후 다시 실행하세요.`);
  return data.user.id;
}

interface Profile {
  sex: "M" | "F";
  birth: string;
  edu: number;
  height: number;
  weight: number;
  moca: number;
  grip: number;
  sts: number;
  gaitTime: number;
  tug: number;
  balance: [number, number | null, number | null];
  dualTime: number;
  fall: boolean;
  pain: string | null;
  tags: string[];
}

function makeProfile(i: number): Profile {
  const sex = i % 3 === 0 ? "M" : "F";
  const weak = i % 2 === 1; // 절반은 신체기능 관리 필요군
  const gaitTime = weak ? between(3.7, 4.6, 2) : between(3.0, 3.6, 2);
  return {
    sex,
    birth: `${1946 + Math.floor(rand() * 10)}-${String(1 + Math.floor(rand() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 27)).padStart(2, "0")}`,
    edu: [6, 9, 12, 16][Math.floor(rand() * 4)],
    height: sex === "M" ? between(160, 172) : between(148, 160),
    weight: sex === "M" ? between(58, 72) : between(47, 62),
    moca: i % 4 === 2 ? 19 + Math.floor(rand() * 4) : 23 + Math.floor(rand() * 5),
    grip: sex === "M" ? (weak ? between(23, 28) : between(29, 36)) : weak ? between(14, 18) : between(18.5, 24),
    sts: weak ? between(12.2, 15.5, 2) : between(8.5, 11.8, 2),
    gaitTime,
    tug: weak ? between(11.5, 14.5, 2) : between(8.0, 11.0, 2),
    balance: weak ? [10, between(6, 10, 2), null] : [10, 10, between(4, 10, 2)],
    dualTime: Math.round(gaitTime * between(1.12, 1.35, 3) * 100) / 100,
    fall: i % 5 === 1,
    pain: i % 4 === 1 ? "무릎 가벼운 통증" : null,
    tags: i % 4 === 1 ? ["knee"] : [],
  };
}

type Item = { code: AssessmentCode; raw: Record<string, unknown>; protocol: Record<string, unknown> };

function items(p: Profile, device: string): Item[] {
  const g = p.grip;
  return [
    { code: "MOCA", raw: { value: p.moca }, protocol: { version: "MoCA-K" } },
    { code: "GRIP", raw: { trial1: g - 0.6, trial2: g, trial3: Math.round((g - 1.1) * 10) / 10 }, protocol: { hand: "both_max", posture: "seated" } },
    { code: "FIVE_STS", raw: { value: p.sts }, protocol: { arms_crossed: true, chair_height_cm: 43 } },
    { code: "GAIT_4M", raw: { distance_m: 4, time_sec: p.gaitTime }, protocol: { start: "static", assistive_device: device } },
    { code: "TUG", raw: { value: p.tug }, protocol: { assistive_device: "none" } },
    {
      code: "SPPB_BALANCE",
      raw: Object.fromEntries(
        [
          ["side_by_side_sec", p.balance[0]],
          ["semi_tandem_sec", p.balance[1]],
          ["tandem_sec", p.balance[2]],
        ].filter(([, v]) => v !== null),
      ),
      protocol: {},
    },
    {
      code: "DUAL_TASK",
      raw: {
        distance_m: 4,
        time_sec: p.dualTime,
        task_type: "serial_subtraction",
        single_correct: 12 + Math.floor(rand() * 5),
        single_errors: Math.floor(rand() * 2),
        single_time_sec: 30,
        dual_correct: 3 + Math.floor(rand() * 2),
        dual_errors: Math.floor(rand() * 2),
        dual_time_sec: p.dualTime,
      },
      protocol: { assistive_device: device },
    },
  ];
}

/** 12주 후 변화: 대부분 소폭 개선, 일부는 변화 없음 */
function improve(p: Profile): Profile {
  return {
    ...p,
    moca: Math.min(30, p.moca + (rand() < 0.5 ? 1 : 0)),
    grip: Math.round((p.grip + between(0.3, 2.2)) * 10) / 10,
    sts: Math.round((p.sts - between(0.2, 1.6, 2)) * 100) / 100,
    gaitTime: Math.round((p.gaitTime - between(0.05, 0.35, 2)) * 100) / 100,
    tug: Math.round((p.tug - between(0.1, 1.1, 2)) * 100) / 100,
    balance: p.balance[2] === null && rand() < 0.5 ? [10, 10, between(3, 8, 2)] : p.balance,
    dualTime: Math.round((p.dualTime - between(0.1, 0.45, 2)) * 100) / 100,
  };
}

function trainingDates(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const dow = d.getUTCDay();
    if (dow === 2 || dow === 4) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export async function seedDemo(db: DemoDb, opts: { password: string; log?: (msg: string) => void }) {
  const log = opts.log ?? (() => {});
  seed = 20261205;
  const existing = await must(db.from("organizations").select("id").eq("name", ORG_NAME), "기관 조회");
  if (existing?.length) {
    throw new Error(`'${ORG_NAME}' 기관이 이미 있습니다. 다시 만들려면 해당 기관 데이터와 데모 계정을 삭제한 뒤 실행하세요.`);
  }
  const standards = ((await must(db.from("reference_standards").select("*").neq("validation_status", "retired"), "기준 조회")) ?? []).map((s: Record<string, unknown>) => ({
    ...s,
    cutoff_value: s.cutoff_value === null ? null : Number(s.cutoff_value),
    mdc: s.mdc === null ? null : Number(s.mdc),
    mcid: s.mcid === null ? null : Number(s.mcid),
  })) as ReferenceStandard[];
  if (!standards.length) throw new Error("reference_standards가 비어 있습니다. supabase/migrations의 SQL을 먼저 실행하세요.");

  const password = opts.password;

  const org = await must(
    db.from("organizations").insert({ name: ORG_NAME, org_type: "senior_welfare", address: "가상시 가상구 1", status: "approved", approved_at: new Date().toISOString() }).select("id").single(),
    "기관 생성",
  );
  const orgId = (org as { id: string }).id;

  const adminId = await createAuthUser(db, ADMIN_EMAIL, password);
  const staffId = await createAuthUser(db, STAFF_EMAIL, password);
  await must(
    db.from("users").insert([
      { id: adminId, organization_id: orgId, role: "org_admin", name: "데모 관리자", email: ADMIN_EMAIL },
      { id: staffId, organization_id: orgId, role: "staff", name: "데모 담당자", email: STAFF_EMAIL },
    ]),
    "사용자 생성",
  );
  await must(
    db.from("memberships").insert([
      { user_id: adminId, organization_id: orgId, role: "org_admin" },
      { user_id: staffId, organization_id: orgId, role: "staff" },
    ]),
    "기관 소속 생성",
  );

  const program = (await must(
    db.from("programs").insert({ organization_id: orgId, name: PROGRAM.name, start_date: PROGRAM.start, end_date: PROGRAM.end, staff_id: staffId, status: "completed", created_by: staffId }).select("id").single(),
    "프로그램 생성",
  )) as { id: string };

  const dates = trainingDates(PROGRAM.start, "2026-11-26");
  const N = 10;
  for (let i = 0; i < N; i++) {
    const p = makeProfile(i);
    const no = `DEMO-${String(i + 1).padStart(3, "0")}`;
    const dropped = i === 9; // 중도탈락
    const noPost = i === 8; // 사후평가 미실시
    const deviceChanged = i === 7; // 사후 보행에 지팡이 사용 → 보행·DTC 지표 통계 제외 예시

    const member = (await must(
      db
        .from("members")
        .insert({
          organization_id: orgId,
          member_no: no,
          name: `가상회원 ${String(i + 1).padStart(2, "0")}`,
          birth_date: p.birth,
          sex: p.sex,
          height_cm: p.height,
          weight_kg: p.weight,
          education_years: p.edu,
          subjective_cognitive_complaint: i % 3 === 1,
          registered_at: "2026-08-20",
          program_label: "브레인 헬스 교실",
          staff_id: staffId,
          created_by: staffId,
        })
        .select("id")
        .single(),
      `회원 ${no}`,
    )) as { id: string };

    await must(
      db.from("consents").insert([
        { organization_id: orgId, member_id: member.id, consent_type: "personal", granted: true, method: "paper", recorded_by: staffId },
        { organization_id: orgId, member_id: member.id, consent_type: "sensitive", granted: true, method: "paper", recorded_by: staffId },
      ]),
      "동의",
    );
    await must(
      db.from("health_profiles").insert({
        organization_id: orgId,
        member_id: member.id,
        conditions: i % 2 === 0 ? "고혈압 (약물 조절 중)" : null,
        pain: p.pain,
        fall_history: p.fall,
        fall_count_12m: p.fall ? 1 : 0,
        assistive_device: "none",
        restriction_tags: p.tags,
        exercise_restrictions: p.tags.length ? "무릎 깊게 굽히는 동작 제외" : null,
        activity_level: i % 2 ? "low" : "moderate",
        created_by: staffId,
      }),
      "건강정보",
    );

    const health = { fall_history: p.fall, fall_count_12m: p.fall ? 1 : 0, assistive_device: "none", pain: p.pain, restriction_tags: p.tags, requires_medical_review: false };

    async function addSession(type: "pre" | "post", date: string, prof: Profile, device: string, baseline: string | null, comment: string | null) {
      const s = (await must(
        db
          .from("assessment_sessions")
          .insert({ organization_id: orgId, member_id: member.id, session_type: type, baseline_session_id: baseline, program_id: program.id, assessed_at: date, location: "프로그램실", assessor_id: staffId, staff_comment: comment, created_by: staffId })
          .select("id")
          .single(),
        "평가 회차",
      )) as { id: string };
      const rows = items(prof, device).map((it) => {
        const { value, details } = computeResult(it.code, "completed", it.raw);
        return { organization_id: orgId, session_id: s.id, type_code: it.code, status: "completed", value, details, protocol: it.protocol, created_by: staffId };
      });
      await must(db.from("assessment_results").insert(rows), "평가 결과");

      const stored: StoredResult[] = rows.map((r) => ({ type_code: r.type_code, status: "completed", value: r.value, details: r.details, protocol: r.protocol }));
      const { metrics, notes } = extractMetrics(stored);
      const age = ageAt(p.birth, date);
      const out = analyze({ age, sex: p.sex, educationYears: p.edu, metrics, standards, health, hasSensitiveConsent: true, allowDraft: allowDraft() });
      await must(
        db.from("analysis_results").insert({
          organization_id: orgId,
          session_id: s.id,
          member_id: member.id,
          age_at_assessment: age,
          metrics,
          findings: { ...out.findings, _notes: notes },
          cognitive_status: out.cognitive_status,
          physical_status: out.physical_status,
          function_type: out.function_type,
          hold_reasons: out.hold_reasons,
          priorities: out.priorities,
          safety_flags: out.safety_flags,
          uses_draft_standards: out.uses_draft_standards,
          engine_version: ENGINE_VERSION,
          created_by: staffId,
        }),
        "분석 결과",
      );
      return s.id;
    }

    const preId = await addSession("pre", `2026-08-${25 + (i % 5)}`, p, "none", null, null);
    if (!dropped && !noPost) {
      await addSession("post", `2026-12-0${1 + (i % 3)}`, improve(p), deviceChanged ? "cane" : "none", preId, "12주 프로그램 후 재평가");
    }

    const pm = (await must(
      db
        .from("program_members")
        .insert({ organization_id: orgId, program_id: program.id, member_id: member.id, joined_at: PROGRAM.start, status: dropped ? "dropped" : "completed", dropped_at: dropped ? "2026-10-15" : null, drop_reason: dropped ? "개인 사정 (가상)" : null })
        .select("id")
        .single(),
      "프로그램 등록",
    )) as { id: string };

    const myDates = dropped ? dates.filter((d) => d <= "2026-10-15") : dates;
    const att = myDates.map((d) => ({ organization_id: orgId, program_id: program.id, program_member_id: pm.id, session_date: d, status: rand() < 0.88 ? "present" : rand() < 0.5 ? "excused" : "absent", recorded_by: staffId }));
    await must(db.from("attendance").insert(att), "출석");
    const logs = att
      .filter((a) => a.status === "present")
      .map((a) => ({ organization_id: orgId, member_id: member.id, program_id: program.id, log_date: a.session_date, performed: rand() < 0.93, duration_min: 40 + Math.floor(rand() * 15), rpe: 3 + Math.floor(rand() * 4), difficulty: "ok", pain: p.pain ? 1 : 0, recorded_by: staffId }));
    if (logs.length) await must(db.from("exercise_logs").insert(logs), "운동 기록");
    log(`  ${no} 생성${dropped ? " (중도탈락)" : noPost ? " (사후평가 없음)" : deviceChanged ? " (사후 보행 보조기 다름)" : ""}`);
  }

  log("\n데모 데이터 생성 완료");
  log(`  기관: ${ORG_NAME} (승인됨)`);
  log(`  기관 관리자: ${ADMIN_EMAIL}`);
  log(`  담당자:      ${STAFF_EMAIL}`);
  log("  운동 계획은 앱의 '운동 계획 > 새 계획'에서 추천을 생성해 확인하세요.");
}

