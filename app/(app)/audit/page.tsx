import { redirect } from "next/navigation";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { getContext } from "@/lib/auth/context";

const ACTION_LABELS: Record<string, string> = {
  select: "조회",
  insert: "생성",
  update: "수정",
  delete: "삭제",
  print: "출력",
  export: "내보내기",
  approve: "승인",
};

/** 감사기록 조회 (명세서 11장). 기관 관리자: 자기 기관, 시스템 관리자: 기관 외 시스템 기록 */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; table?: string }> }) {
  const ctx = await getContext();
  if (ctx.role !== "org_admin" && ctx.role !== "system_admin") redirect("/");
  const { action = "", table = "" } = await searchParams;
  let q = ctx.supabase.from("audit_logs").select("id, actor_id, action, table_name, record_id, detail, created_at").order("created_at", { ascending: false }).limit(300);
  if (action) q = q.eq("action", action);
  if (table) q = q.eq("table_name", table);
  const [{ data: logs }, { data: users }] = await Promise.all([q, ctx.supabase.from("users").select("id, name")]);
  const nameOf = new Map((users ?? []).map((u) => [u.id, u.name]));

  return (
    <>
      <PageHeader title="접근 기록" description="건강정보 조회·수정·삭제·출력 기록 (최근 300건). 기록은 수정·삭제할 수 없습니다." />
      <Card>
        <form className="mb-4 flex flex-wrap gap-2">
          <select name="action" defaultValue={action} className="input !w-36">
            <option value="">전체 행위</option>
            {Object.entries(ACTION_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input name="table" defaultValue={table} placeholder="테이블명 (예: members)" className="input !w-56" />
          <button className="btn-secondary">조회</button>
        </form>
        {(logs ?? []).length === 0 ? (
          <Empty>기록이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>시각</th>
                  <th>사용자</th>
                  <th>행위</th>
                  <th>대상</th>
                  <th>상세</th>
                </tr>
              </thead>
              <tbody>
                {(logs ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap tabular-nums">{new Date(l.created_at).toLocaleString("ko-KR")}</td>
                    <td>{l.actor_id ? nameOf.get(l.actor_id) ?? l.actor_id.slice(0, 8) : "시스템"}</td>
                    <td>
                      <Badge tone={l.action === "delete" ? "red" : l.action === "select" ? "gray" : "blue"}>{ACTION_LABELS[l.action] ?? l.action}</Badge>
                    </td>
                    <td className="text-xs">
                      {l.table_name}
                      <span className="text-slate-400"> {l.record_id?.slice(0, 8)}</span>
                    </td>
                    <td className="text-xs text-slate-500">{l.detail ? JSON.stringify(l.detail) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
