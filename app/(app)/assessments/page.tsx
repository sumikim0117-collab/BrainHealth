import Link from "next/link";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { SESSION_TYPE_LABELS, fmtDate } from "@/lib/labels";

export default async function AssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; from?: string; to?: string }>;
}) {
  const ctx = await requireOrgUser();
  const { type = "", from = "", to = "" } = await searchParams;
  let q = ctx.supabase
    .from("assessment_sessions")
    .select("id, session_type, assessed_at, members(id, name, member_no), analysis_results(function_type, is_current)")
    .order("assessed_at", { ascending: false })
    .limit(300);
  if (type) q = q.eq("session_type", type);
  if (from) q = q.gte("assessed_at", from);
  if (to) q = q.lte("assessed_at", to);
  const { data } = await q;

  return (
    <>
      <PageHeader
        title="측정·평가"
        description="평가 이력 (ASM-009)"
        actions={
          <Link href="/assessments/new" className="btn-primary">
            + 신규 평가
          </Link>
        }
      />
      <Card>
        <form className="mb-4 flex flex-wrap gap-2">
          <select name="type" defaultValue={type} className="input !w-36">
            <option value="">전체 유형</option>
            {Object.entries(SESSION_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input type="date" name="from" defaultValue={from} className="input !w-44" aria-label="시작일" />
          <input type="date" name="to" defaultValue={to} className="input !w-44" aria-label="종료일" />
          <button className="btn-secondary">조회</button>
        </form>
        {(data ?? []).length === 0 ? (
          <Empty>평가 기록이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>측정일</th>
                  <th>회원</th>
                  <th>유형</th>
                  <th>기능 유형</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((s) => {
                  const m = s.members as unknown as { id: string; name: string; member_no: string } | null;
                  const an = (s.analysis_results as { function_type: string | null; is_current: boolean }[]).find((a) => a.is_current);
                  return (
                    <tr key={s.id}>
                      <td className="tabular-nums">{fmtDate(s.assessed_at)}</td>
                      <td>
                        {m && (
                          <Link href={`/members/${m.id}`} className="link">
                            {m.name} <span className="text-slate-400">({m.member_no})</span>
                          </Link>
                        )}
                      </td>
                      <td>{SESSION_TYPE_LABELS[s.session_type]}</td>
                      <td>{an?.function_type ? `TYPE ${an.function_type}` : <Badge tone="amber">분류 보류</Badge>}</td>
                      <td className="text-right">
                        <Link href={`/assessments/${s.id}`} className="link">
                          결과 보기
                        </Link>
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
