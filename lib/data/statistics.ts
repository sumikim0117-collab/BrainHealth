import "server-only";
import type { AppContext } from "@/lib/auth/context";
import { allowDraft } from "@/lib/env";
import { ageAt, type Finding } from "@/lib/engines/analysis";
import { METRIC_ORDER, METRICS, type MetricCode, type Metrics } from "@/lib/engines/metrics";
import { compareProtocols, mismatchedMetrics } from "@/lib/engines/protocol";
import type { StoredResult } from "@/lib/engines/scoring";
import { pairedAnalysis, type PairedResult } from "@/lib/engines/stats";
import { loadStandards } from "./assessments";

type DB = AppContext["supabase"];

export interface IndividualChange {
  member_id: string;
  member_no: string;
  name: string;
  age: number;
  pre_date: string;
  post_date: string;
  pre: Metrics;
  post: Metrics;
  excluded: MetricCode[];
}

export interface GroupStat {
  group: string;
  n: number;
  mean_change: number | null;
  dz: number | null;
}

export interface MetricStat {
  metric: MetricCode;
  result: PairedResult;
  excluded_protocol: number;
  missing: number;
  by_age: GroupStat[];
  by_baseline: GroupStat[];
  change_reference: { mdc: number | null; mcid: number | null; draft: boolean } | null;
  reached_mdc: number | null;
  reached_mcid: number | null;
}

export interface ProgramStats {
  program: { id: string; name: string; start_date: string; end_date: string };
  participants: number;
  dropped: number;
  paired_members: number;
  attendance_rate: number | null;
  attendance_records: number;
  performance_rate: number | null;
  log_records: number;
  completion_rate: number | null;
  metrics: MetricStat[];
  individuals: IndividualChange[];
  uses_draft: boolean;
  generated_at: string;
}

function ageGroup(age: number): string {
  if (age >= 80) return "80대 이상";
  if (age >= 70) return "70대";
  if (age >= 60) return "60대";
  return "60세 미만";
}

function groupStats(groups: Map<string, { pre: number[]; post: number[] }>, direction: 1 | -1): GroupStat[] {
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "ko"))
    .map(([group, g]) => {
      const r = pairedAnalysis(g.pre, g.post, direction);
      return { group, n: r.n, mean_change: r.mean_change, dz: r.dz };
    });
}

/** STA-001~011: 프로그램 단위 성과분석 */
export async function computeProgramStats(db: DB, programId: string): Promise<ProgramStats | null> {
  const { data: program } = await db.from("programs").select("id, name, start_date, end_date").eq("id", programId).maybeSingle();
  if (!program) return null;

  const { data: pms } = await db
    .from("program_members")
    .select("id, status, member_id, members(id, name, member_no, birth_date)")
    .eq("program_id", programId);
  const parts = (pms ?? []) as unknown as {
    id: string;
    status: string;
    member_id: string;
    members: { id: string; name: string; member_no: string; birth_date: string };
  }[];
  const memberIds = parts.map((p) => p.member_id);

  // 사후평가: 프로그램에 연결되었거나(program_id), 연결 정보 없이 프로그램 시작 이후 실시된 것. 회원별 최신 1건.
  const { data: posts } = memberIds.length
    ? await db
        .from("assessment_sessions")
        .select("id, member_id, assessed_at, baseline_session_id, program_id")
        .in("member_id", memberIds)
        .eq("session_type", "post")
        .not("baseline_session_id", "is", null)
        .gte("assessed_at", program.start_date)
        .order("assessed_at", { ascending: false })
    : { data: [] };
  const postByMember = new Map<string, { id: string; assessed_at: string; baseline_session_id: string }>();
  for (const s of posts ?? []) {
    if (s.program_id && s.program_id !== programId) continue;
    if (!postByMember.has(s.member_id)) postByMember.set(s.member_id, s as { id: string; assessed_at: string; baseline_session_id: string });
  }

  const sessionIds = [...postByMember.values()].flatMap((p) => [p.id, p.baseline_session_id]);
  const [{ data: analyses }, { data: results }, { data: preSessions }, standards] = await Promise.all([
    sessionIds.length
      ? db.from("analysis_results").select("session_id, metrics, findings").in("session_id", sessionIds).eq("is_current", true)
      : Promise.resolve({ data: [] }),
    sessionIds.length
      ? db.from("assessment_results").select("session_id, type_code, status, value, details, protocol").in("session_id", sessionIds).eq("is_current", true)
      : Promise.resolve({ data: [] }),
    sessionIds.length ? db.from("assessment_sessions").select("id, assessed_at").in("id", sessionIds) : Promise.resolve({ data: [] }),
    loadStandards(db),
  ]);
  const anBySession = new Map((analyses ?? []).map((a) => [a.session_id, a as { metrics: Metrics; findings: Record<string, Finding> }]));
  const resBySession = new Map<string, StoredResult[]>();
  for (const r of (results ?? []) as (StoredResult & { session_id: string })[]) {
    const list = resBySession.get(r.session_id) ?? [];
    list.push(r);
    resBySession.set(r.session_id, list);
  }
  const dateBySession = new Map((preSessions ?? []).map((s) => [s.id, s.assessed_at as string]));

  const individuals: IndividualChange[] = [];
  const baselineFlags = new Map<string, Record<string, Finding>>();
  for (const p of parts) {
    const post = postByMember.get(p.member_id);
    if (!post) continue;
    const preA = anBySession.get(post.baseline_session_id);
    const postA = anBySession.get(post.id);
    if (!preA || !postA) continue;
    const diffs = compareProtocols(resBySession.get(post.baseline_session_id) ?? [], resBySession.get(post.id) ?? []);
    const preDate = dateBySession.get(post.baseline_session_id) ?? "";
    individuals.push({
      member_id: p.member_id,
      member_no: p.members.member_no,
      name: p.members.name,
      age: ageAt(p.members.birth_date, preDate || post.assessed_at),
      pre_date: preDate,
      post_date: post.assessed_at,
      pre: preA.metrics,
      post: postA.metrics,
      excluded: [...mismatchedMetrics(diffs)],
    });
    baselineFlags.set(p.member_id, preA.findings);
  }

  let usesDraft = false;
  const metrics: MetricStat[] = [];
  for (const code of METRIC_ORDER) {
    const def = METRICS[code];
    const pre: number[] = [];
    const post: number[] = [];
    let excludedProtocol = 0;
    let missing = 0;
    const byAge = new Map<string, { pre: number[]; post: number[] }>();
    const byBase = new Map<string, { pre: number[]; post: number[] }>();
    const used: IndividualChange[] = [];
    for (const ind of individuals) {
      const a = ind.pre[code];
      const b = ind.post[code];
      if (a == null || b == null) {
        if (a != null || b != null) missing++;
        continue;
      }
      if (ind.excluded.includes(code)) {
        excludedProtocol++;
        continue;
      }
      pre.push(a);
      post.push(b);
      used.push(ind);
      const ag = byAge.get(ageGroup(ind.age)) ?? { pre: [], post: [] };
      ag.pre.push(a);
      ag.post.push(b);
      byAge.set(ageGroup(ind.age), ag);
      const flag = baselineFlags.get(ind.member_id)?.[code]?.status;
      const bk = flag === "flagged" ? "초기 관리 필요군" : flag === "ok" ? "초기 양호군" : "기준 없음";
      const bg = byBase.get(bk) ?? { pre: [], post: [] };
      bg.pre.push(a);
      bg.post.push(b);
      byBase.set(bk, bg);
    }
    if (!pre.length && !missing && !excludedProtocol) continue;

    // STA-010: 검증된(승인) MDC·MCID만 적용. 개발 모드에서는 초안도 표시하되 표시를 붙인다.
    const ref = standards.find(
      (s) =>
        s.metric_code === code &&
        (s.mdc !== null || s.mcid !== null) &&
        (s.validation_status === "approved" || (allowDraft() && s.validation_status === "draft")),
    );
    let reachedMdc: number | null = null;
    let reachedMcid: number | null = null;
    if (ref) {
      if (ref.validation_status === "draft") usesDraft = true;
      const changes = post.map((b, i) => b - pre[i]);
      if (ref.mdc !== null) reachedMdc = changes.filter((c) => Math.abs(c) >= ref.mdc! && def.direction * c > 0).length;
      if (ref.mcid !== null) reachedMcid = changes.filter((c) => def.direction * c >= ref.mcid!).length;
    }

    metrics.push({
      metric: code,
      result: pairedAnalysis(pre, post, def.direction),
      excluded_protocol: excludedProtocol,
      missing,
      by_age: groupStats(byAge, def.direction),
      by_baseline: groupStats(byBase, def.direction),
      change_reference: ref ? { mdc: ref.mdc, mcid: ref.mcid, draft: ref.validation_status === "draft" } : null,
      reached_mdc: reachedMdc,
      reached_mcid: reachedMcid,
    });
  }

  // STA-011: 운영 성과
  const pmIds = parts.map((p) => p.id);
  const [{ data: att }, { data: logs }] = await Promise.all([
    pmIds.length ? db.from("attendance").select("status").in("program_member_id", pmIds) : Promise.resolve({ data: [] }),
    db.from("exercise_logs").select("performed").eq("program_id", programId),
  ]);
  const attRows = att ?? [];
  const logRows = logs ?? [];
  const dropped = parts.filter((p) => p.status === "dropped").length;

  return {
    program,
    participants: parts.length,
    dropped,
    paired_members: individuals.length,
    attendance_rate: attRows.length ? attRows.filter((a) => a.status === "present").length / attRows.length : null,
    attendance_records: attRows.length,
    performance_rate: logRows.length ? logRows.filter((l) => l.performed).length / logRows.length : null,
    log_records: logRows.length,
    completion_rate: parts.length ? individuals.length / parts.length : null,
    metrics,
    individuals,
    uses_draft: usesDraft,
    generated_at: new Date().toISOString(),
  };
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(4)) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** STA-012: CSV 출력 (요약 + 개인별 변화량). 엑셀 한글 표시를 위해 BOM을 붙인다. */
export function statsToCsv(s: ProgramStats): string {
  const lines: string[] = [];
  const row = (...cells: unknown[]) => lines.push(cells.map(csvCell).join(","));
  row("프로그램", s.program.name, "기간", `${s.program.start_date}~${s.program.end_date}`);
  row("참여", s.participants, "중도탈락", s.dropped, "대응표본", s.paired_members);
  row("출석률", s.attendance_rate, "수행률", s.performance_rate, "완료율(사전·사후 확보)", s.completion_rate);
  row();
  row("지표", "단위", "n", "사전 평균", "사전 SD", "사후 평균", "사후 SD", "평균 변화", "95% CI 하한", "95% CI 상한", "dz", "t", "df", "p (paired t)", "Wilcoxon V", "p (Wilcoxon)", "프로토콜 제외", "결측", "비고");
  for (const m of s.metrics) {
    const r = m.result;
    const def = METRICS[m.metric];
    row(def.label, def.unit, r.n, r.pre.mean, r.pre.sd, r.post.mean, r.post.sd, r.mean_change, r.ci95?.[0], r.ci95?.[1], r.dz, r.t, r.df, r.p_ttest, r.wilcoxon?.v, r.wilcoxon?.p, m.excluded_protocol, m.missing, r.unavailable_reason ?? "");
  }
  row();
  row("개인별 변화량 (STA-003)");
  row("회원번호", "이름", "연령", "사전일", "사후일", ...METRIC_ORDER.flatMap((c) => [`${METRICS[c].label} 사전`, `${METRICS[c].label} 사후`, `${METRICS[c].label} 변화`, `${METRICS[c].label} 변화율(%)`]));
  for (const i of s.individuals) {
    row(
      i.member_no,
      i.name,
      i.age,
      i.pre_date,
      i.post_date,
      ...METRIC_ORDER.flatMap((c) => {
        const a = i.pre[c] ?? null;
        const b = i.post[c] ?? null;
        const ex = i.excluded.includes(c);
        const d = a !== null && b !== null && !ex ? b - a : null;
        return [a, b, ex ? "프로토콜 다름" : d, d !== null && a ? (d / a) * 100 : null];
      }),
    );
  }
  row();
  row("해석 주의", "비교집단 없는 사전·사후 분석은 관찰된 변화이며 인과적 효과 또는 치매 예방을 입증하지 않습니다. dz 0.2·0.5·0.8은 관례적 참고값입니다.");
  return "﻿" + lines.join("\r\n");
}
