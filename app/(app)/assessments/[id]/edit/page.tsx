import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getCurrentResults, getSession } from "@/lib/data/assessments";
import { getMember } from "@/lib/data/members";
import { updateAssessmentAction } from "../../actions";
import { AssessmentItemFields } from "../../item-fields";

export default async function EditAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const session = await getSession(ctx.supabase, id);
  if (!session) notFound();
  const [member, results] = await Promise.all([getMember(ctx.supabase, session.member_id), getCurrentResults(ctx.supabase, id)]);

  return (
    <>
      <PageHeader
        title={`측정값 수정 — ${member?.name ?? ""}`}
        description="바뀐 항목만 새 버전으로 저장되고 이전 값과 수정자·시각은 기록으로 남습니다."
        back={{ href: `/assessments/${id}`, label: "평가 결과" }}
      />
      <ActionForm action={updateAssessmentAction.bind(null, id)} className="space-y-6">
        <Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="측정일">
              <input name="assessed_at" type="date" defaultValue={session.assessed_at} required className="input" />
            </Field>
            <Field label="측정 장소">
              <input name="location" defaultValue={session.location ?? ""} className="input" />
            </Field>
            <Field label="수정 사유 (필수)">
              <input name="edit_reason" required className="input" placeholder="예: 입력 오류 정정" />
            </Field>
          </div>
        </Card>
        <AssessmentItemFields existing={results} />
        <div className="flex justify-end">
          <SubmitButton>수정 저장 후 재분석</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
