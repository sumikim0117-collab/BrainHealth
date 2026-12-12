import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { requireOrgAdmin } from "@/lib/auth/context";
import { ORG_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { createStaffAction, updateOrgAction, updateStaffAction, uploadLogoAction } from "./actions";

export default async function OrganizationPage() {
  const ctx = await requireOrgAdmin();
  const { data: users } = await ctx.supabase.from("users").select("id, name, email, role, active, created_at").order("created_at");
  const org = ctx.org;

  return (
    <>
      <PageHeader title="기관 관리" description="기관 정보와 담당자 계정 (ORG-004~006)" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="기관 정보">
          <ActionForm action={updateOrgAction} className="space-y-3">
            <Field label="기관명">
              <input name="name" defaultValue={org.name} required className="input" />
            </Field>
            <Field label="기관 유형">
              <select name="org_type" defaultValue={org.org_type} className="input">
                {Object.entries(ORG_TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="주소">
              <input name="address" defaultValue={org.address ?? ""} className="input" />
            </Field>
            <Field label="연락처">
              <input name="phone" defaultValue={org.phone ?? ""} className="input" />
            </Field>
            <SubmitButton>저장</SubmitButton>
          </ActionForm>
          <ActionForm action={uploadLogoAction} className="mt-6 space-y-2 border-t border-slate-100 pt-4">
            <Field label="결과지 로고 (PNG, 1MB 이하)" hint={org.logo_path ? "로고가 등록되어 있습니다. 새 파일을 올리면 교체됩니다." : "등록된 로고가 없습니다."}>
              <input type="file" name="logo" accept="image/png" className="input" />
            </Field>
            <SubmitButton className="btn-secondary">로고 업로드</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="담당자 계정 등록">
          <ActionForm action={createStaffAction} className="space-y-3" resetOnSuccess>
            <Field label="이름">
              <input name="name" required className="input" />
            </Field>
            <Field label="이메일 (로그인 ID)">
              <input name="email" type="email" required className="input" autoComplete="off" />
            </Field>
            <Field label="권한">
              <select name="role" defaultValue="staff" className="input">
                <option value="staff">기관 담당자</option>
                <option value="org_admin">기관 관리자</option>
              </select>
            </Field>
            <Field label="초기 비밀번호" hint="10자 이상, 영문자와 숫자 포함">
              <input name="password" type="password" required className="input" autoComplete="new-password" />
            </Field>
            <SubmitButton>계정 생성</SubmitButton>
          </ActionForm>
        </Card>
      </div>

      <Card title={`계정 목록 (${(users ?? []).length})`} className="mt-4">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>이름</th>
                <th>이메일</th>
                <th>권한·상태</th>
              </tr>
            </thead>
            <tbody>
              {(users ?? []).map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.name} {u.id === ctx.userId && <Badge tone="brand">본인</Badge>}
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <ActionForm action={updateStaffAction.bind(null, u.id)} className="flex flex-wrap items-center gap-2">
                      <select name="role" defaultValue={u.role} className="input !w-36 !min-h-8 !py-1 text-xs" aria-label="권한">
                        <option value="staff">{ROLE_LABELS.staff}</option>
                        <option value="org_admin">{ROLE_LABELS.org_admin}</option>
                      </select>
                      <label className="flex items-center gap-1 text-xs">
                        <input type="checkbox" name="active" defaultChecked={u.active} className="h-4 w-4" /> 활성
                      </label>
                      <SubmitButton className="btn-secondary btn-sm">변경</SubmitButton>
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
