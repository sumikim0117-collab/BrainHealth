import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import type { FunctionType, SafetyFlag } from "@/lib/engines/analysis";
import { fmtDate, SESSION_TYPE_LABELS } from "@/lib/labels";

const MATRIX: { type: FunctionType; name: string; desc: string }[] = [
  { type: "A", name: "Active Brain", desc: "인지 양호 · 신체 양호" },
  { type: "B", name: "Brain Focus", desc: "인지 관리 · 신체 양호" },
  { type: "C", name: "Muscle Focus", desc: "인지 양호 · 신체 관리" },
  { type: "D", name: "Brain & Muscle", desc: "인지·신체 통합 관리" },
];

type Rel<T> = T | null;
const one = <T,>(v: unknown) => v as Rel<T>;

/** 대시보드: 회원 현황, 평가 현황, 운영 현황 (명세서 5장) */
export default async function DashboardPage() {
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);

  const [members, sessions, analyses, plans, att, recent, programs] = await Promise.all([
    db.from("members").select("id, status"),
    db.from("assessment_sessions").select("member_id, session_type"),
    db.from("analysis_results").select("session_id, member_id, function_type, safety_flags, created_at, members(id, name, member_no)").eq("is_current", true),
    db.from("exercise_plans").select("id, status, function_type, created_at, members(id, name, member_no)").order("created_at", { ascending: false }),
    db.from("attendance").select("status").gte("session_date", since),
    db
      .from("assessment_sessions")
      .select("id, session_type, assessed_at, members(id, name, member_no), analysis_results(function_type, is_current)")
      .order("assessed_at", { ascending: false })
      .limit(8),
    db.from("programs").select("id, name, start_date, end_date").gte("end_date", today).order("end_date"),
  ]);

  const memberRows = members.data ?? [];
  const active = memberRows.filter((m) => m.status === "active").length;
  const sess = sessions.data ?? [];
  const assessed = new Set(sess.filter((s) => s.session_type === "pre").map((s) => s.member_id)).size;
  const reassessed = new Set(sess.filter((s) => s.session_type === "post").map((s) => s.member_id)).size;
  const attRows = att.data ?? [];
  const attRate = attRows.length ? Math.round((attRows.filter((a) => a.status === "present").length / attRows.length) * 100) : null;
  const assessRate = memberRows.length ? Math.round((assessed / memberRows.length) * 100) : null;

  // 회원별 최신 분석 1건 기준 기능 유형 분포
  const latestByMember = new Map<string, NonNullable<typeof analyses.data>[number]>();
  for (const a of analyses.data ?? []) {
    const prev = latestByMember.get(a.member_id);
    if (!prev || String(a.created_at) > String(prev.created_at)) latestByMember.set(a.member_id, a);
  }
  const typeCounts = new Map<string, number>();
  for (const a of latestByMember.values()) typeCounts.set(a.function_type ?? "hold", (typeCounts.get(a.function_type ?? "hold") ?? 0) + 1);
  const classified = latestByMember.size;

  // 검토·승인 대기: 승인 전 운동 계획 + 안전 확인이 필요한 회원 (최신 분석 기준)
  const draftPlans = (plans.data ?? []).filter((p) => p.status === "draft");
  const safety = [...latestByMember.values()]
    .map((a) => ({ a, flags: ((a.safety_flags ?? []) as SafetyFlag[]).filter(Boolean) }))
    .filter((x) => x.flags.length > 0);
  const queue = [
    ...draftPlans.map((p) => {
      const m = one<{ id: string; name: string; member_no: string }>(p.members);
      return { key: `p-${p.id}`, href: `/plans/${p.id}`, name: m?.name ?? "—", no: m?.member_no ?? "", detail: `운동 프로그램 초안${p.function_type ? ` · TYPE ${p.function_type}` : ""}`, tag: <Badge tone="amber">승인 대기</Badge> };
    }),
    ...safety.map(({ a, flags }) => {
      const m = one<{ id: string; name: string; member_no: string }>(a.members);
      const hold = flags.some((f) => f.level === "hold");
      return { key: `s-${a.session_id}`, href: `/assessments/${a.session_id}`, name: m?.name ?? "—", no: m?.member_no ?? "", detail: flags.map((f) => f.message).join(" · "), tag: <Badge tone={hold ? "red" : "amber"}>{hold ? "추천 보류" : "안전성 검토"}</Badge> };
    }),
  ].slice(0, 6);

  return (
    <>
      <PageHeader
        title="기관 운영 대시보드"
        badge={<Badge tone="gray">비진단 건강증진 목적</Badge>}
        description={`${ctx.org.name} · ${fmtDate(today)} 기준`}
        actions={
          <>
            <Link href="/statistics" className="btn-secondary">
              <Icon name="printer" className="h-4 w-4" />
              기관 성과분석
            </Link>
            <Link href="/assessments/new" className="btn-primary">
              <Icon name="plusCircle" className="h-4 w-4" />
              신규 측정·평가
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="등록 회원" icon="users" value={`${memberRows.length}명`} sub={`활동 ${active}명 · 휴면·종료 ${memberRows.length - active}명`} href="/members" />
        <Stat label="사전평가 완료율" icon="clipboard" value={assessRate === null ? "—" : `${assessRate}%`} inline={`${assessed} / ${memberRows.length}명`} sub="사전평가를 1회 이상 받은 회원" href="/assessments" />
        <Stat label="재평가 완료" icon="activity" value={`${reassessed}명`} inline={`대응표본 n=${reassessed}`} sub="사전·사후 비교 분석 가능" href="/statistics" />
        <Stat label="최근 30일 출석률" icon="calendar" value={attRate === null ? "—" : `${attRate}%`} sub={`출석 기록 ${attRows.length}건`} href="/programs" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <Card
            title="최근 측정·평가"
            actions={
              <Link href="/assessments" className="link text-sm">
                전체 보기
              </Link>
            }
          >
            {(recent.data ?? []).length === 0 ? (
              <Empty>평가 기록이 없습니다.</Empty>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>회원</th>
                      <th>구분</th>
                      <th>기능 유형</th>
                      <th className="text-right">평가일</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(recent.data ?? []).map((s) => {
                      const m = one<{ id: string; name: string; member_no: string }>(s.members);
                      const cur = ((s.analysis_results ?? []) as { function_type: string | null; is_current: boolean }[]).find((a) => a.is_current);
                      return (
                        <tr key={s.id}>
                          <td>
                            <Link href={`/assessments/${s.id}`} className="font-semibold text-slate-900 hover:underline">
                              {m?.name}
                            </Link>
                            <span className="code ml-2 text-slate-500">{m?.member_no}</span>
                          </td>
                          <td>{SESSION_TYPE_LABELS[s.session_type]}</td>
                          <td>{cur ? cur.function_type ? <Badge tone={cur.function_type === "D" ? "amber" : "blue"}>TYPE {cur.function_type}</Badge> : <Badge>분류 보류</Badge> : <span className="text-slate-400">—</span>}</td>
                          <td className="text-right tabular-nums text-slate-600">{fmtDate(s.assessed_at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="운영 중인 프로그램">
            {(programs.data ?? []).length === 0 ? (
              <Empty>운영 중인 프로그램이 없습니다.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {(programs.data ?? []).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <Link href={`/programs/${p.id}`} className="font-semibold text-slate-900 hover:underline">
                      {p.name}
                    </Link>
                    <span className="tabular-nums text-slate-500">
                      {fmtDate(p.start_date)} – {fmtDate(p.end_date)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <Card title="Brain–Muscle Matrix">
            <p className="-mt-3 mb-4 text-sm text-slate-600">
              회원별 최신 분석 기준 · 분류 {classified - (typeCounts.get("hold") ?? 0)}명 · 분류 보류 {typeCounts.get("hold") ?? 0}명
            </p>
            <div className="grid grid-cols-2 gap-2">
              {MATRIX.map((m) => {
                const n = typeCounts.get(m.type) ?? 0;
                const hot = m.type === "D";
                return (
                  <div key={m.type} className={`rounded-xl border p-4 ${hot ? "border-amber-200 bg-amber-100" : "border-slate-200 bg-slate-50"}`}>
                    <div className="flex items-center justify-between text-sm">
                      <span className={`font-medium ${hot ? "text-amber-900" : "text-slate-700"}`}>TYPE {m.type}</span>
                      <span className={`tabular-nums ${hot ? "text-amber-900" : "text-slate-700"}`}>{n}명</span>
                    </div>
                    <p className={`mt-1 font-semibold ${hot ? "text-amber-900" : "text-slate-900"}`}>{m.name}</p>
                    <p className={`mt-0.5 text-sm ${hot ? "text-amber-800" : "text-slate-600"}`}>{m.desc}</p>
                  </div>
                );
              })}
            </div>
            <p className="hint mt-3">TYPE 분류는 운동 추천 목적의 자체 유형이며 질환 분류가 아닙니다.</p>
          </Card>

          <Card title="안전성 검토 및 승인 대기" actions={<Icon name="shield" className="h-5 w-5 text-amber-600" />}>
            <p className="-mt-3 mb-2 text-sm text-slate-600">운동 제한·보류 조건이 있거나 담당자 승인이 필요한 회원입니다.</p>
            {queue.length === 0 ? (
              <Empty>검토할 항목이 없습니다.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {queue.map((q) => (
                  <li key={q.key}>
                    <Link href={q.href} className="flex items-center gap-3 py-3 hover:bg-slate-50/60">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">
                          {q.name} <span className="code ml-1 font-normal text-slate-500">{q.no}</span>
                        </p>
                        <p className="mt-0.5 truncate text-sm text-slate-600">{q.detail}</p>
                      </div>
                      {q.tag}
                      <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
