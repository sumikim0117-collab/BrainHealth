import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { requireSystemAdmin } from "@/lib/auth/context";
import { ORG_STATUS_LABELS, ORG_TYPE_LABELS, ROLE_LABELS, fmtDate } from "@/lib/labels";
import { createOrgAction, deleteOrgAction, setOrgStatusAction, updateOrgInfoAction } from "../actions";

type Org = { id: string; name: string; org_type: string; contact_name: string | null; address: string | null; phone: string | null; status: string; created_at: string; approved_at: string | null };
type Mem = { organization_id: string; role: "org_admin" | "staff"; active: boolean; users: { name: string; email: string | null } | null };

function OrgFields({ org }: { org?: Org }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="기관명">
        <input name="name" defaultValue={org?.name} required className="input" />
      </Field>
      <Field label="기관 유형">
        <select name="org_type" defaultValue={org?.org_type ?? "senior_welfare"} className="input">
          {Object.entries(ORG_TYPE_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <Field label="기관 담당자 성명">
        <input name="contact_name" defaultValue={org?.contact_name ?? ""} className="input" />
      </Field>
      <Field label="주소">
        <input name="address" defaultValue={org?.address ?? ""} className="input" />
      </Field>
      <Field label="연락처">
        <input name="phone" defaultValue={org?.phone ?? ""} className="input" />
      </Field>
    </div>
  );
}

/** ORG-002: 기관 관리 (등록·수정·삭제·승인). 시스템 관리자는 기관 정보만 보고 회원 건강정보에는 접근하지 않는다. */
export default async function AdminOrganizationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requireSystemAdmin();
  const { status = "" } = await searchParams;
  let q = ctx.supabase.from("organizations").select("id, name, org_type, contact_name, address, phone, status, created_at, approved_at").order("created_at", { ascending: false });
  if (status) q = q.eq("status", status);
  const [{ data: orgRows }, { data: memRows }, { count: pendingCount }] = await Promise.all([
    q,
    ctx.supabase.from("memberships").select("organization_id, role, active, users(name, email)").order("created_at"),
    ctx.supabase.from("organizations").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const orgs = (orgRows ?? []) as Org[];
  const mems = (memRows ?? []) as unknown as Mem[];

  return (
    <>
      <PageHeader title="기관 관리" description="담당강사를 배정할 기관을 등록·수정하고, 가입 신청 기관을 승인합니다." />

      <Card title="기관 등록">
        <ActionForm action={createOrgAction} className="space-y-3" resetOnSuccess>
          <OrgFields />
          <p className="text-xs text-slate-500">시스템 관리자가 등록한 기관은 바로 &apos;승인&apos; 상태가 됩니다. 등록 후 계정·소속 관리에서 담당강사를 배정하세요.</p>
          <SubmitButton>기관 등록</SubmitButton>
        </ActionForm>
      </Card>

      <Card className="mt-4">
        <form className="mb-4 flex gap-2">
          <select name="status" defaultValue={status} className="input !w-44">
            <option value="">전체</option>
            {Object.entries(ORG_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
                {v === "pending" && pendingCount ? ` (${pendingCount})` : ""}
              </option>
            ))}
          </select>
          <button className="btn-secondary">조회</button>
        </form>
        {orgs.length === 0 ? (
          <Empty>해당하는 기관이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>기관</th>
                  <th>유형</th>
                  <th>{ROLE_LABELS.org_admin}</th>
                  <th>{ROLE_LABELS.staff}</th>
                  <th>등록일</th>
                  <th>상태</th>
                  <th>처리</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => {
                  const active = mems.filter((m) => m.organization_id === o.id && m.active);
                  const admins = active.filter((m) => m.role === "org_admin");
                  const staffCount = active.filter((m) => m.role === "staff").length;
                  return (
                    <tr key={o.id} className="align-top">
                      <td className="min-w-56">
                        <p className="font-medium">{o.name}</p>
                        {o.contact_name && <p className="text-xs text-slate-700">담당자 {o.contact_name}</p>}
                        <p className="text-xs text-slate-500">
                          {o.address ?? ""} {o.phone ?? ""}
                        </p>
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs text-brand-700 hover:underline">정보 수정</summary>
                          <ActionForm action={updateOrgInfoAction.bind(null, o.id)} className="mt-2 space-y-3 rounded-lg border border-slate-100 p-3">
                            <OrgFields org={o} />
                            <SubmitButton className="btn-primary btn-sm">저장</SubmitButton>
                          </ActionForm>
                        </details>
                      </td>
                      <td>{ORG_TYPE_LABELS[o.org_type]}</td>
                      <td className="text-xs">
                        {admins.length === 0
                          ? "—"
                          : admins.map((a, i) => (
                              <p key={i}>
                                {a.users?.name ?? "—"}
                                {a.users?.email ? <span className="text-slate-500"> · {a.users.email}</span> : null}
                              </p>
                            ))}
                      </td>
                      <td className="tabular-nums">
                        <Link href="/admin/users" className="link">
                          {staffCount}명
                        </Link>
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
                        <ActionForm action={deleteOrgAction.bind(null, o.id)} className="mt-2">
                          <SubmitButton
                            className="text-xs text-red-600 hover:underline"
                            confirm={`${o.name}을(를) 삭제할까요?\n배정된 강사·관리자의 소속도 함께 해제됩니다. 회원 등 데이터가 있는 기관은 삭제되지 않습니다.`}
                          >
                            기관 삭제
                          </SubmitButton>
                        </ActionForm>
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
