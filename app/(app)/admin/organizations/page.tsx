import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { requireSystemAdmin } from "@/lib/auth/context";
import { ORG_STATUS_LABELS, ORG_TYPE_LABELS, fmtDate } from "@/lib/labels";
import { setOrgStatusAction } from "../actions";

/** ORG-002: 기관 승인. 시스템 관리자는 기관 정보만 보고 회원 건강정보에는 접근하지 않는다. */
export default async function AdminOrganizationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requireSystemAdmin();
  const { status = "pending" } = await searchParams;
  let q = ctx.supabase.from("organizations").select("id, name, org_type, address, phone, status, created_at, approved_at").order("created_at", { ascending: false });
  if (status) q = q.eq("status", status);
  const [{ data: orgs }, { data: adminRows }] = await Promise.all([
    q,
    ctx.supabase.from("memberships").select("organization_id, users(name, email)").eq("role", "org_admin").order("created_at"),
  ]);
  const admins = ((adminRows ?? []) as unknown as { organization_id: string; users: { name: string; email: string | null } | null }[]).map((a) => ({
    organization_id: a.organization_id,
    name: a.users?.name ?? "—",
    email: a.users?.email ?? "",
  }));

  return (
    <>
      <PageHeader title="기관 승인" description="가입 신청 기관을 검토하고 승인합니다." />
      <Card>
        <form className="mb-4 flex gap-2">
          <select name="status" defaultValue={status} className="input !w-40">
            <option value="">전체</option>
            {Object.entries(ORG_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button className="btn-secondary">조회</button>
        </form>
        {(orgs ?? []).length === 0 ? (
          <Empty>해당하는 기관이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>기관</th>
                  <th>유형</th>
                  <th>관리자</th>
                  <th>신청일</th>
                  <th>상태</th>
                  <th>처리</th>
                </tr>
              </thead>
              <tbody>
                {(orgs ?? []).map((o) => {
                  const admin = (admins ?? []).find((a) => a.organization_id === o.id);
                  return (
                    <tr key={o.id}>
                      <td>
                        <p className="font-medium">{o.name}</p>
                        <p className="text-xs text-slate-500">
                          {o.address ?? ""} {o.phone ?? ""}
                        </p>
                      </td>
                      <td>{ORG_TYPE_LABELS[o.org_type]}</td>
                      <td className="text-xs">
                        {admin ? (
                          <>
                            {admin.name}
                            <br />
                            {admin.email}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="tabular-nums">{fmtDate(o.created_at)}</td>
                      <td>
                        <Badge tone={o.status === "approved" ? "green" : o.status === "pending" ? "amber" : "gray"}>{ORG_STATUS_LABELS[o.status]}</Badge>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {(o.status === "approved" ? ["suspended"] : o.status === "pending" ? ["approved", "rejected"] : ["approved"]).map((st) => (
                            <ActionForm key={st} action={setOrgStatusAction.bind(null, o.id)}>
                              <input type="hidden" name="status" value={st} />
                              <SubmitButton
                                className={st === "approved" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
                                confirm={`${o.name}을(를) '${ORG_STATUS_LABELS[st]}' 처리할까요?`}
                              >
                                {st === "approved" ? "승인" : st === "rejected" ? "반려" : "이용 중지"}
                              </SubmitButton>
                            </ActionForm>
                          ))}
                        </div>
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
