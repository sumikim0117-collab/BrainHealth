import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisSummary, FindingsTable } from "@/components/analysis-view";
import { Card, DraftNotice, PageHeader } from "@/components/ui";
import { logAccess } from "@/lib/audit";
import { requireOrgUser } from "@/lib/auth/context";
import { loadIndividualReport } from "@/lib/data/reports";
import { ageAt } from "@/lib/engines/analysis";
import { DOMAIN_LABELS } from "@/lib/engines/metrics";
import { MANAGEMENT_DIRECTION, NON_DIAGNOSTIC_NOTICE, SESSION_TYPE_LABELS, SEX_LABELS, SLOT_LABELS, fmtDate } from "@/lib/labels";

/** 결과지 화면 미리보기 (RPT-001~004, RPT-006). PDF는 같은 데이터로 서버에서 생성한다. */
export default async function IndividualReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const d = await loadIndividualReport(ctx, id);
  if (!d) notFound();
  await logAccess(ctx.supabase, "select", "assessment_sessions", id, { view: "report_preview" });
  const { member, session, analysis } = d;

  const { data: others } = await ctx.supabase
    .from("assessment_sessions")
    .select("id, session_type, assessed_at")
    .eq("member_id", member.id)
    .order("assessed_at", { ascending: false });

  return (
    <>
      <PageHeader
        title="개인별 평가 결과지"
        description={`${d.org.name} · ${member.name} · ${fmtDate(session.assessed_at)}`}
        back={{ href: `/assessments/${id}`, label: "평가 결과" }}
        actions={
          <a href={`/api/reports/individual/${id}`} className="btn-primary">
            A4 PDF 출력
          </a>
        }
      />
      {(others ?? []).length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          <span className="text-slate-500">평가일별 결과지:</span>
          {(others ?? []).map((o) => (
            <Link key={o.id} href={`/reports/individual/${o.id}`} className={o.id === id ? "font-bold" : "link"}>
              {fmtDate(o.assessed_at)} ({SESSION_TYPE_LABELS[o.session_type]})
            </Link>
          ))}
        </div>
      )}
      <div className="space-y-4">
        <Card>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-slate-500">이름</dt>
              <dd className="font-medium">
                {member.name} ({member.member_no})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">성별·연령</dt>
              <dd>
                {SEX_LABELS[member.sex]} · {ageAt(member.birth_date, session.assessed_at)}세
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">평가일</dt>
              <dd>
                {fmtDate(session.assessed_at)} ({SESSION_TYPE_LABELS[session.session_type]})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">담당강사</dt>
              <dd>{d.assessorName ?? "—"}</dd>
            </div>
          </dl>
        </Card>
        {analysis && (
          <>
            <DraftNotice show={analysis.uses_draft_standards} />
            <Card title="기능 요약">
              <AnalysisSummary a={analysis} />
            </Card>
            <Card title="기능별 측정 결과와 참고 기준">
              <FindingsTable a={analysis} />
            </Card>
            <Card title="관리 방향">
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {analysis.priorities.map((p) => (
                  <li key={p}>
                    <strong>{DOMAIN_LABELS[p as keyof typeof DOMAIN_LABELS]}</strong> — {MANAGEMENT_DIRECTION[p]}
                  </li>
                ))}
              </ol>
              {d.plan && (
                <div className="mt-3">
                  <p className="text-sm font-medium">
                    승인된 추천 운동 ({d.plan.plan.duration_weeks}주 · 주 {d.plan.plan.sessions_per_week}회)
                  </p>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {d.plan.items.map((it) => (
                      <li key={it.id}>
                        [{SLOT_LABELS[it.slot]}] {it.exercise_library?.name}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </>
        )}
        <Card title="담당자 의견">
          <p className="whitespace-pre-wrap text-sm">{session.staff_comment || "—"}</p>
          <Link href={`/assessments/${id}`} className="link mt-2 inline-block text-xs">
            의견 작성·수정
          </Link>
        </Card>
        <p className="text-xs text-slate-500">{NON_DIAGNOSTIC_NOTICE}</p>
      </div>
    </>
  );
}
