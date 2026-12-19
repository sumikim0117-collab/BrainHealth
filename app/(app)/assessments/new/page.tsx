import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getConsentStatus, getMember, getOrgStaff } from "@/lib/data/members";
import { SESSION_TYPE_LABELS, fmtDate } from "@/lib/labels";
import { createAssessmentAction } from "../actions";
import { AssessmentItemFields } from "../item-fields";

export default async function NewAssessmentPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string; type?: string; baseline?: string }>;
}) {
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const { member: memberId, type, baseline } = await searchParams;

  // ASM-001: 평가 대상 선택
  if (!memberId) {
    const { data: members } = await db.from("members").select("id, member_no, name").eq("status", "active").order("name");
    return (
      <>
        <PageHeader title="신규 평가" back={{ href: "/assessments", label: "평가 이력" }} />
        <Card title="평가 대상 선택">
          <form className="flex flex-wrap gap-2">
            <select name="member" required className="input max-w-md">
              <option value="">회원 선택</option>
              {(members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.member_no})
                </option>
              ))}
            </select>
            <button className="btn-primary">다음</button>
          </form>
        </Card>
      </>
    );
  }

  const member = await getMember(db, memberId);
  if (!member) return <div className="alert-error">회원을 찾을 수 없습니다.</div>;
  const consent = await getConsentStatus(db, memberId);
  if (!consent.sensitive?.granted) {
    return (
      <>
        <PageHeader title="신규 평가" back={{ href: `/members/${memberId}`, label: member.name }} />
        <div className="alert-warn">민감정보(건강정보) 처리 동의가 없어 평가를 입력할 수 없습니다. 회원 상세에서 동의를 먼저 기록하세요.</div>
      </>
    );
  }

  const [{ data: pres }, { data: programs }, staff] = await Promise.all([
    db.from("assessment_sessions").select("id, assessed_at").eq("member_id", memberId).eq("session_type", "pre").order("assessed_at", { ascending: false }),
    db.from("program_members").select("programs(id, name)").eq("member_id", memberId),
    getOrgStaff(db, ctx.org.id),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const defaultType = type === "mid" || type === "post" ? type : (pres ?? []).length ? "post" : "pre";

  return (
    <>
      <PageHeader title={`신규 평가 — ${member.name}`} description={member.member_no} back={{ href: `/members/${memberId}`, label: member.name }} />
      <ActionForm action={createAssessmentAction.bind(null, memberId)} className="space-y-6">
        <Card title="평가 정보">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="평가 유형">
              <select name="session_type" defaultValue={defaultType} className="input">
                {Object.entries(SESSION_TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="연결할 사전평가" hint="중간·사후 평가는 필수 (대응표본 연결)">
              <select name="baseline_session_id" defaultValue={baseline ?? pres?.[0]?.id ?? ""} className="input">
                <option value="">없음 (사전평가)</option>
                {(pres ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    사전평가 {fmtDate(p.assessed_at)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="측정일">
              <input name="assessed_at" type="date" defaultValue={today} required className="input" />
            </Field>
            <Field label="측정 장소">
              <input name="location" className="input" placeholder="예: 2층 프로그램실" />
            </Field>
            <Field label="측정자">
              <select name="assessor_id" defaultValue={ctx.userId} className="input">
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="운영 프로그램">
              <select name="program_id" defaultValue="" className="input">
                <option value="">선택 안 함</option>
                {(programs ?? []).map((p) => {
                  const pr = p.programs as unknown as { id: string; name: string } | null;
                  return pr ? (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ) : null;
                })}
              </select>
            </Field>
          </div>
        </Card>
        <div>
          <h2 className="mb-2 text-base font-semibold">평가 항목 (P0)</h2>
          <AssessmentItemFields />
        </div>
        <div className="flex justify-end">
          <SubmitButton>저장하고 분석</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
