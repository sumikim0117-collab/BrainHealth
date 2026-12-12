import Link from "next/link";
import { AnalysisSummary } from "@/components/analysis-view";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, DraftNotice, Field, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getCurrentAnalysis, getSession } from "@/lib/data/assessments";
import { getMember } from "@/lib/data/members";
import { SESSION_TYPE_LABELS, fmtDate } from "@/lib/labels";
import { generatePlanAction } from "../actions";

export default async function NewPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; supersedes?: string }>;
}) {
  const ctx = await requireOrgUser();
  const { session: sessionId, supersedes } = await searchParams;
  if (!sessionId) {
    return (
      <>
        <PageHeader title="맞춤 운동 추천" back={{ href: "/plans", label: "운동 프로그램" }} />
        <div className="alert-info">
          추천은 평가 결과에서 시작합니다. <Link href="/assessments" className="link">평가 이력</Link>에서 회원의 평가 결과를 열고
          &lsquo;맞춤 운동 추천&rsquo;을 누르세요.
        </div>
      </>
    );
  }
  const session = await getSession(ctx.supabase, sessionId);
  if (!session) return <div className="alert-error">평가 회차를 찾을 수 없습니다.</div>;
  const [member, analysis] = await Promise.all([getMember(ctx.supabase, session.member_id), getCurrentAnalysis(ctx.supabase, sessionId)]);

  return (
    <>
      <PageHeader
        title={`맞춤 운동 추천 — ${member?.name}`}
        description={`${SESSION_TYPE_LABELS[session.session_type]}평가 ${fmtDate(session.assessed_at)} 결과 기준`}
        back={{ href: `/assessments/${sessionId}`, label: "평가 결과" }}
      />
      <div className="space-y-4">
        {supersedes && <div className="alert-info">재평가 결과로 기존 프로그램을 대체하는 새 프로그램을 만듭니다. 승인하면 기존 프로그램은 보관됩니다 (PRG-008).</div>}
        {analysis && (
          <>
            <DraftNotice show={analysis.uses_draft_standards} />
            <Card title="분석 결과">
              <AnalysisSummary a={analysis} />
            </Card>
          </>
        )}
        <Card title="프로그램 조건">
          <ActionForm action={generatePlanAction.bind(null, sessionId)} className="space-y-4">
            <input type="hidden" name="supersedes" value={supersedes ?? ""} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="기간 (EXR-005)">
                <select name="duration_weeks" defaultValue="12" className="input">
                  <option value="4">4주</option>
                  <option value="8">8주</option>
                  <option value="12">12주</option>
                </select>
              </Field>
              <Field label="주당 횟수">
                <select name="sessions_per_week" defaultValue="2" className="input">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      주 {n}회
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="text-xs text-slate-500">
              규칙 기반으로 초안을 만듭니다 (생성형 AI 미사용). 실제 운동 강도와 운동량은 담당자가 안전성과 건강 상태를 검토한 뒤 확정합니다.
            </p>
            <SubmitButton>추천 초안 생성</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
