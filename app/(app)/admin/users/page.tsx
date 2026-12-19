import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { requireSystemAdmin } from "@/lib/auth/context";
import { getLoginMethods } from "@/lib/data/accounts";
import { ORG_STATUS_LABELS, ROLE_LABELS, fmtDate } from "@/lib/labels";
import { assignOrgAction, removeMembershipAction, resetPasswordAction, setAccountActiveAction, updateMembershipAction } from "./actions";

type MembershipRow = { id: string; organization_id: string; role: "org_admin" | "staff"; active: boolean };
type UserRow = { id: string; name: string; email: string | null; active: boolean; created_at: string; memberships: MembershipRow[] };

const FILTERS: Record<string, string> = { "": "전체", unassigned: "배정 대기", inactive: "비활성 계정" };

/** 강사·기관 관리자 계정: 기관 배정(여러 기관 가능), 권한, 계정 활성, 비밀번호 초기화 */
export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  const ctx = await requireSystemAdmin();
  const { q = "", filter = "" } = await searchParams;
  const [{ data: userRows }, { data: orgRows }, methods] = await Promise.all([
    ctx.supabase
      .from("users")
      .select("id, name, email, active, created_at, memberships(id, organization_id, role, active)")
      .neq("role", "system_admin")
      .order("created_at", { ascending: false }),
    ctx.supabase.from("organizations").select("id, name, status").order("name"),
    getLoginMethods(),
  ]);
  const orgs = (orgRows ?? []) as { id: string; name: string; status: string }[];
  const orgById = new Map(orgs.map((o) => [o.id, o]));
  const assignable = orgs.filter((o) => o.status !== "rejected");

  const keyword = q.trim().toLowerCase();
  const users = ((userRows ?? []) as unknown as UserRow[]).filter((u) => {
    if (keyword && !`${u.name} ${u.email ?? ""}`.toLowerCase().includes(keyword)) return false;
    if (filter === "unassigned") return !u.memberships.some((m) => m.active);
    if (filter === "inactive") return !u.active;
    return true;
  });
  const waiting = ((userRows ?? []) as unknown as UserRow[]).filter((u) => !u.memberships.some((m) => m.active)).length;

  return (
    <>
      <PageHeader title="계정·소속 관리" description="담당강사가 직접 가입하면 이곳에서 파견 기관과 권한(담당강사·기관관리자)을 배정합니다. 한 사람을 여러 기관에 배정할 수 있습니다." />
      <Card>
        <form className="mb-4 flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="이름·이메일 검색" className="input !w-56" />
          <select name="filter" defaultValue={filter} className="input !w-40">
            {Object.entries(FILTERS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
                {v === "unassigned" && waiting ? ` (${waiting})` : ""}
              </option>
            ))}
          </select>
          <button className="btn-secondary">조회</button>
        </form>

        {users.length === 0 ? (
          <Empty>해당하는 계정이 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>계정</th>
                  <th>소속 기관·권한</th>
                  <th>기관 배정</th>
                  <th>계정 관리</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const login = methods.get(u.id) ?? [];
                  const hasPassword = login.includes("email") && !!u.email;
                  const memberOf = new Set(u.memberships.filter((m) => m.active).map((m) => m.organization_id));
                  return (
                    <tr key={u.id} className="align-top">
                      <td className="min-w-48">
                        <p className="font-medium">
                          {u.name} {!u.active && <Badge tone="gray">비활성</Badge>}
                        </p>
                        <p className="text-xs text-slate-500">{u.email || "이메일 없음"}</p>
                        <p className="mt-1 flex flex-wrap gap-1">
                          {login.includes("kakao") && <Badge tone="amber">카카오</Badge>}
                          {login.includes("email") && <Badge tone="brand">이메일</Badge>}
                          {!memberOf.size && <Badge tone="amber">배정 대기</Badge>}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">가입 {fmtDate(u.created_at)}</p>
                      </td>
                      <td className="min-w-72">
                        {u.memberships.length === 0 ? (
                          <span className="text-sm text-slate-400">소속 없음</span>
                        ) : (
                          <ul className="space-y-2">
                            {u.memberships.map((m) => {
                              const o = orgById.get(m.organization_id);
                              return (
                                <li key={m.id} className="rounded-lg border border-slate-100 p-2">
                                  <p className="text-sm font-medium">
                                    {o?.name ?? "알 수 없는 기관"}{" "}
                                    {o && o.status !== "approved" && <span className="text-xs text-slate-500">({ORG_STATUS_LABELS[o.status]})</span>}
                                  </p>
                                  <ActionForm action={updateMembershipAction.bind(null, m.id)} className="mt-1 flex flex-wrap items-center gap-2">
                                    <select name="role" defaultValue={m.role} className="input !w-32 !min-h-8 !py-1 text-xs" aria-label="권한">
                                      <option value="staff">{ROLE_LABELS.staff}</option>
                                      <option value="org_admin">{ROLE_LABELS.org_admin}</option>
                                    </select>
                                    <label className="flex items-center gap-1 text-xs">
                                      <input type="checkbox" name="active" defaultChecked={m.active} className="h-4 w-4" /> 활성
                                    </label>
                                    <SubmitButton className="btn-secondary btn-sm">변경</SubmitButton>
                                  </ActionForm>
                                  <ActionForm action={removeMembershipAction.bind(null, m.id)} className="mt-1">
                                    <SubmitButton className="text-xs text-red-600 hover:underline" confirm={`${u.name}님을 ${o?.name ?? "이 기관"}에서 해제할까요?`}>
                                      소속 해제
                                    </SubmitButton>
                                  </ActionForm>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </td>
                      <td className="min-w-60">
                        <ActionForm action={assignOrgAction.bind(null, u.id)} className="space-y-2">
                          <select name="organization_id" defaultValue="" className="input !min-h-8 !py-1 text-xs" aria-label="배정할 기관">
                            <option value="" disabled>
                              기관 선택
                            </option>
                            {assignable
                              .filter((o) => !memberOf.has(o.id))
                              .map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name}
                                  {o.status !== "approved" ? ` (${ORG_STATUS_LABELS[o.status]})` : ""}
                                </option>
                              ))}
                          </select>
                          <div className="flex gap-2">
                            <select name="role" defaultValue="staff" className="input !min-h-8 !py-1 text-xs" aria-label="권한">
                              <option value="staff">{ROLE_LABELS.staff}</option>
                              <option value="org_admin">{ROLE_LABELS.org_admin}</option>
                            </select>
                            <SubmitButton className="btn-primary btn-sm shrink-0">배정</SubmitButton>
                          </div>
                        </ActionForm>
                      </td>
                      <td className="min-w-64">
                        {hasPassword ? (
                          <ActionForm action={resetPasswordAction.bind(null, u.id)} className="space-y-2">
                            <input
                              name="password"
                              type="text"
                              placeholder="새 비밀번호 (비우면 임시 비밀번호 생성)"
                              className="input !min-h-8 !py-1 text-xs"
                              autoComplete="off"
                            />
                            <SubmitButton className="btn-secondary btn-sm" confirm={`${u.name}님의 비밀번호를 초기화할까요?`}>
                              비밀번호 초기화
                            </SubmitButton>
                          </ActionForm>
                        ) : (
                          <p className="text-xs text-slate-500">카카오 계정은 비밀번호가 없습니다.</p>
                        )}
                        <ActionForm action={setAccountActiveAction.bind(null, u.id)} className="mt-3">
                          <input type="hidden" name="active" value={u.active ? "false" : "true"} />
                          <SubmitButton
                            className={u.active ? "text-xs text-red-600 hover:underline" : "btn-secondary btn-sm"}
                            confirm={u.active ? `${u.name}님의 계정을 비활성화할까요? 모든 기관에서 이용할 수 없게 됩니다.` : undefined}
                          >
                            {u.active ? "계정 비활성화" : "계정 활성화"}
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
