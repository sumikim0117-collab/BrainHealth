import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { requireOrgAdmin } from "@/lib/auth/context";
import { ORG_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { updateOrgAction, uploadLogoAction } from "./actions";

type StaffRow = { user_id: string; role: "org_admin" | "staff"; active: boolean; users: { name: string; email: string | null; active: boolean } | null };

export default async function OrganizationPage() {
  const ctx = await requireOrgAdmin();
  const org = ctx.org;
  const [{ data }, { data: extra }] = await Promise.all([
    ctx.supabase.from("memberships").select("user_id, role, active, users(name, email, active)").eq("organization_id", org.id).order("created_at"),
    ctx.supabase.from("organizations").select("contact_name").eq("id", org.id).maybeSingle(),
  ]);
  const staff = (data ?? []) as unknown as StaffRow[];
  const contactName = (extra as { contact_name: string | null } | null)?.contact_name ?? "";

  return (
    <>
      <PageHeader title="기관 관리" description="기관 정보와 소속 강사 (ORG-004~006)" />
      <div className="grid gap-4">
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
            <Field label="기관 담당자 성명">
              <input name="contact_name" defaultValue={contactName} className="input" />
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

      </div>

      <Card title={`소속 담당강사·기관관리자 (${staff.length})`} className="mt-4">
        <p className="mb-3 text-sm text-slate-500">
          강사는 직접 회원가입(이메일·카카오)하고, 시스템 관리자가 기관에 배정합니다. 배정·권한 변경·비밀번호 초기화는 시스템 관리자에게 요청하세요.
        </p>
        {staff.length === 0 ? (
          <Empty>배정된 담당강사가 없습니다.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>이메일</th>
                  <th>권한</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.user_id}>
                    <td>
                      {s.users?.name ?? "—"} {s.user_id === ctx.userId && <Badge tone="brand">본인</Badge>}
                    </td>
                    <td>{s.users?.email || "—"}</td>
                    <td>{ROLE_LABELS[s.role]}</td>
                    <td>{s.active && s.users?.active !== false ? <Badge tone="green">활성</Badge> : <Badge tone="gray">비활성</Badge>}</td>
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
