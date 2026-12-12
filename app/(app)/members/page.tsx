import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { ageAt, type SafetyFlag } from "@/lib/engines/analysis";
import { MEMBER_STATUS_LABELS, SEX_LABELS, fmtDate } from "@/lib/labels";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; program?: string }>;
}) {
  const ctx = await requireOrgUser();
  const { q = "", status = "", program = "" } = await searchParams;

  let query = ctx.supabase
    .from("members")
    .select("id, member_no, name, birth_date, sex, status, registered_at, program_label")
    .order("registered_at", { ascending: false })
    .limit(500);
  if (q.trim()) {
    const s = q.trim().replace(/[%,()]/g, "");
    query = query.or(`name.ilike.%${s}%,member_no.ilike.%${s}%`);
  }
  if (status) query = query.eq("status", status);

  const [{ data: members }, { data: programs }, { data: allStatus }] = await Promise.all([
    query,
    ctx.supabase.from("programs").select("id, name").order("start_date", { ascending: false }),
    ctx.supabase.from("members").select("status"),
  ]);
  const statusCount = (st: string) => (allStatus ?? []).filter((m) => !st || m.status === st).length;
  const chipHref = (st: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (program) p.set("program", program);
    if (st) p.set("status", st);
    const qs = p.toString();
    return qs ? `/members?${qs}` : "/members";
  };

  // 프로그램별 검색 (MEM-003)
  let allowed: Set<string> | null = null;
  if (program) {
    const { data: pm } = await ctx.supabase.from("program_members").select("member_id").eq("program_id", program);
    allowed = new Set((pm ?? []).map((r) => r.member_id as string));
  }
  const rows = (members ?? []).filter((m) => !allowed || allowed.has(m.id));

  // 평가 상태 (MEM-002): 회원별 최근 평가일
  const ids = rows.map((m) => m.id);
  const lastAssessed = new Map<string, { date: string; type: string }>();
  // 회원별 최신 분석: 기능 유형·안전 확인 표시
  const latest = new Map<string, { type: string | null; flags: SafetyFlag[]; at: string }>();
  if (ids.length) {
    const [{ data: sessions }, { data: analyses }] = await Promise.all([
      ctx.supabase.from("assessment_sessions").select("member_id, assessed_at, session_type").in("member_id", ids).order("assessed_at", { ascending: false }),
      ctx.supabase.from("analysis_results").select("member_id, function_type, safety_flags, created_at").in("member_id", ids).eq("is_current", true),
    ]);
    for (const s of sessions ?? []) {
      if (!lastAssessed.has(s.member_id)) lastAssessed.set(s.member_id, { date: s.assessed_at, type: s.session_type });
    }
    for (const a of analyses ?? []) {
      const prev = latest.get(a.member_id);
      if (!prev || String(a.created_at) > prev.at) latest.set(a.member_id, { type: a.function_type, flags: (a.safety_flags ?? []) as SafetyFlag[], at: String(a.created_at) });
    }
  }
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        title="회원 관리 및 안전정보"
        badge={<Badge tone="gray">{`전체 ${statusCount("")}명 · 활동 ${statusCount("active")}명`}</Badge>}
        description="회원 등록, 개인정보 동의 이력, 낙상·보조기 안전관리 및 평가 이력 조회"
        actions={
          <Link href="/members/new" className="btn-primary">
            <Icon name="userPlus" className="h-4 w-4" />
            신규 회원 등록
          </Link>
        }
      />
      <Card className="mb-4 !p-4">
        <form className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-60 flex-1">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input name="q" defaultValue={q} placeholder="이름 또는 회원번호 검색" className="input pl-9" aria-label="이름 또는 회원번호" />
          </label>
          {status && <input type="hidden" name="status" value={status} />}
          <select name="program" defaultValue={program} className="input !w-auto min-w-48" aria-label="프로그램">
            <option value="">전체 프로그램</option>
            {(programs ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className="btn-secondary">검색</button>
          <div className="flex flex-wrap gap-1.5 sm:ml-auto">
            {[["", "전체"], ...Object.entries(MEMBER_STATUS_LABELS)].map(([v, l]) => (
              <Link
                key={v}
                href={chipHref(v)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${status === v ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {l} ({statusCount(v)})
              </Link>
            ))}
          </div>
        </form>
      </Card>
      <Card className="!p-0">
        {rows.length === 0 ? (
          <Empty>조건에 맞는 회원이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="!pl-5">회원번호 / 성명</th>
                  <th>연령·성별</th>
                  <th>기능 유형</th>
                  <th>안전 확인</th>
                  <th>최근 평가</th>
                  <th>등록일</th>
                  <th className="!pr-5 text-right">상태</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const la = lastAssessed.get(m.id);
                  const an = latest.get(m.id);
                  const hold = an?.flags.some((f) => f.level === "hold");
                  return (
                    <tr key={m.id}>
                      <td className="!pl-5">
                        <Link href={`/members/${m.id}`} className="font-semibold text-slate-900 hover:underline">
                          {m.name}
                        </Link>
                        <p className="code text-slate-500">{m.member_no}</p>
                      </td>
                      <td className="whitespace-nowrap text-slate-700">
                        {ageAt(m.birth_date, today)}세 · {SEX_LABELS[m.sex]}
                      </td>
                      <td>
                        {!an ? (
                          <span className="text-slate-400">—</span>
                        ) : an.type ? (
                          <Badge tone={an.type === "D" ? "amber" : "blue"}>TYPE {an.type}</Badge>
                        ) : (
                          <Badge>분류 보류</Badge>
                        )}
                      </td>
                      <td>
                        {an && an.flags.length > 0 ? (
                          <span title={an.flags.map((f) => f.message).join("\n")}>
                            <Badge tone={hold ? "red" : "amber"}>{hold ? "추천 보류" : "안전관리 주의"}</Badge>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {la ? (
                          <span className="text-slate-700">
                            {fmtDate(la.date)} <span className="text-slate-500">({la.type === "pre" ? "사전" : la.type === "mid" ? "중간" : "사후"})</span>
                          </span>
                        ) : (
                          <Badge tone="amber">미평가</Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap tabular-nums text-slate-600">{fmtDate(m.registered_at)}</td>
                      <td className="!pr-5 text-right">
                        <Badge tone={m.status === "active" ? "green" : "gray"}>{MEMBER_STATUS_LABELS[m.status]}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
