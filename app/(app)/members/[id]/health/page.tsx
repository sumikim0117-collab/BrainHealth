import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, PageHeader } from "@/components/ui";
import { logAccess } from "@/lib/audit";
import { requireOrgUser } from "@/lib/auth/context";
import { getConsentStatus, getLatestHealth, getMember } from "@/lib/data/members";
import { saveHealthAction } from "../../actions";
import { HealthFields } from "../../fields";

export default async function HealthPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const member = await getMember(ctx.supabase, id);
  if (!member) notFound();
  const [health, consent] = await Promise.all([getLatestHealth(ctx.supabase, id), getConsentStatus(ctx.supabase, id)]);
  await logAccess(ctx.supabase, "select", "health_profiles", id, { view: "health_edit" });

  return (
    <>
      <PageHeader
        title="건강·안전 정보 갱신"
        description="저장하면 새 이력으로 추가되고 이전 기록은 보존됩니다."
        back={{ href: `/members/${id}`, label: member.name }}
      />
      {consent.sensitive?.granted ? (
        <ActionForm action={saveHealthAction.bind(null, id)} className="space-y-6">
          <Card>
            <HealthFields h={health} />
          </Card>
          <div className="flex justify-end">
            <SubmitButton>저장</SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <div className="alert-warn">민감정보 처리 동의가 없어 건강정보를 입력할 수 없습니다.</div>
      )}
    </>
  );
}
