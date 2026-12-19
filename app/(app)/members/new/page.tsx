import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getOrgStaff } from "@/lib/data/members";
import { createMemberAction } from "../actions";
import { HealthFields, MemberFields } from "../fields";

export default async function NewMemberPage() {
  const ctx = await requireOrgUser();
  const staff = await getOrgStaff(ctx.supabase, ctx.org.id);
  return (
    <>
      <PageHeader title="회원 등록" back={{ href: "/members", label: "회원 목록" }} />
      <ActionForm action={createMemberAction} className="space-y-6">
        <Card title="기본정보">
          <MemberFields staff={staff} />
        </Card>
        <Card title="개인정보 동의">
          <div className="space-y-3 text-sm">
            <label className="flex items-start gap-2">
              <input type="checkbox" name="consent_personal" className="mt-0.5 h-4 w-4" required />
              <span>
                <strong>개인정보 수집·이용 동의 (필수)</strong> — 이름, 생년월일, 성별, 신체정보 등 회원 관리에 필요한 정보
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="consent_sensitive" className="mt-0.5 h-4 w-4" />
              <span>
                <strong>민감정보(건강정보) 처리 동의</strong> — 건강정보 입력, 측정·평가, 운동 추천에 필요합니다. 동의하지
                않으면 건강정보와 평가를 입력할 수 없습니다.
              </span>
            </label>
            <div className="max-w-xs">
              <label className="label">동의 방법</label>
              <select name="consent_method" className="input" defaultValue="paper">
                <option value="paper">서면</option>
                <option value="tablet">태블릿 서명</option>
                <option value="guardian">보호자 대리</option>
              </select>
            </div>
          </div>
        </Card>
        <Card title="건강·안전 정보 (민감정보 동의 시 저장)">
          <p className="hint mb-4 !mt-0">서비스에 필요한 최소 항목만 입력하세요. 수집 범위는 개인정보 검토 후 확정됩니다.</p>
          <HealthFields />
        </Card>
        <div className="flex justify-end">
          <SubmitButton>회원 등록</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
