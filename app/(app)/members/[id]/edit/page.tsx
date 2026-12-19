import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getMember, getOrgStaff } from "@/lib/data/members";
import { updateMemberAction } from "../../actions";
import { MemberFields } from "../../fields";

export default async function EditMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const [member, staff] = await Promise.all([getMember(ctx.supabase, id), getOrgStaff(ctx.supabase, ctx.org.id)]);
  if (!member) notFound();
  return (
    <>
      <PageHeader title="회원 정보 수정" back={{ href: `/members/${id}`, label: member.name }} />
      <ActionForm action={updateMemberAction.bind(null, id)} className="space-y-6">
        <Card title="기본정보·상태">
          <MemberFields m={member} staff={staff} showStatus />
        </Card>
        <div className="flex justify-end">
          <SubmitButton>저장</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
