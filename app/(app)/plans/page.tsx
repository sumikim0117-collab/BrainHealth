import Link from "next/link";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { PLAN_STATUS_LABELS, fmtDate } from "@/lib/labels";

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requireOrgUser();
  const { status = "" } = await searchParams;
  let q = ctx.supabase
    .from("exercise_plans")
    .select("id, function_type, goal, duration_weeks, sessions_per_week, status, created_at, approved_at, members(id, name, member_no)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (status) q = q.eq("status", status);
  const { data } = await q;

  return (
    <>
      <PageHeader title="맞춤 운동 프로그램" description="평가 결과 화면에서 추천을 생성하고, 여기서 검토·승인합니다." />
      <Card>
        <form className="mb-4 flex gap-2">
          <select name="status" defaultValue={status} className="input !w-44">
            <option value="">전체 상태</option>
            {Object.entries(PLAN_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button className="btn-secondary">조회</button>
        </form>
        {(data ?? []).length === 0 ? (
          <Empty>운동 프로그램이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>생성일</th>
                  <th>회원</th>
                  <th>유형·목표</th>
                  <th>기간</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((p) => {
                  const m = p.members as unknown as { id: string; name: string; member_no: string } | null;
                  return (
                    <tr key={p.id}>
                      <td className="tabular-nums">
                        <Link href={`/plans/${p.id}`} className="link">
                          {fmtDate(p.created_at)}
                        </Link>
                      </td>
                      <td>{m ? `${m.name} (${m.member_no})` : "—"}</td>
                      <td>
                        {p.function_type ? `TYPE ${p.function_type}` : "—"} · {p.goal}
                      </td>
                      <td>
                        {p.duration_weeks}주 · 주 {p.sessions_per_week}회
                      </td>
                      <td>
                        <Badge tone={p.status === "approved" ? "green" : p.status === "draft" ? "amber" : "gray"}>
                          {PLAN_STATUS_LABELS[p.status]}
                        </Badge>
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
