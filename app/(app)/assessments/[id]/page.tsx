import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisSummary, FindingsTable } from "@/components/analysis-view";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, DraftNotice, PageHeader } from "@/components/ui";
import { ITEM_DEFS } from "@/lib/assessment-form";
import { logAccess } from "@/lib/audit";
import { requireOrgUser } from "@/lib/auth/context";
import { analysisNotes, getCurrentAnalysis, getCurrentResults, getSession } from "@/lib/data/assessments";
import { getMember } from "@/lib/data/members";
import { compareProtocols } from "@/lib/engines/protocol";
import { RESULT_STATUS_LABELS, SESSION_TYPE_LABELS, fmtDate } from "@/lib/labels";
import { rerunAnalysisAction, saveCommentAction } from "../actions";

function fmtDetail(v: unknown): string {
  if (typeof v === "boolean") return v ? "예" : "아니오";
  if (v && typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export default async function AssessmentResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const session = await getSession(db, id);
  if (!session) notFound();
  await logAccess(db, "select", "assessment_sessions", id, { view: "assessment_result" });

  const [member, results, analysis, history, assessor, baselineResults] = await Promise.all([
    getMember(db, session.member_id),
    getCurrentResults(db, id),
    getCurrentAnalysis(db, id),
    db
      .from("assessment_results")
      .select("id, type_code, status, value, version, created_at, protocol")
      .eq("session_id", id)
      .eq("is_current", false)
      .order("created_at", { ascending: false }),
    session.assessor_id ? db.from("users").select("name").eq("id", session.assessor_id).maybeSingle() : Promise.resolve({ data: null }),
    session.baseline_session_id ? getCurrentResults(db, session.baseline_session_id) : Promise.resolve([]),
  ]);
  if (!member) notFound();
  const diffs = compareProtocols(baselineResults, results);
  const notes = analysisNotes(analysis);
  const nameOf = (code: string) => ITEM_DEFS.find((d) => d.code === code)?.name ?? code;

  return (
    <>
      <PageHeader
        title={`평가 결과 — ${member.name}`}
        description={`${SESSION_TYPE_LABELS[session.session_type]}평가 · ${fmtDate(session.assessed_at)} · 측정자 ${(assessor.data as { name: string } | null)?.name ?? "—"}${session.location ? ` · ${session.location}` : ""}`}
        back={{ href: `/members/${member.id}`, label: member.name }}
        actions={
          <>
            <Link href={`/assessments/${id}/edit`} className="btn-secondary">
              측정값 수정
            </Link>
            <Link href={`/reports/individual/${id}`} className="btn-secondary">
              결과지 보기
            </Link>
            <a href={`/api/reports/individual/${id}`} className="btn-secondary">
              결과지 PDF
            </a>
            {analysis?.function_type && (
              <Link href={`/plans/new?session=${id}`} className="btn-primary">
                맞춤 운동 추천
              </Link>
            )}
          </>
        }
      />

      <div className="space-y-4">
        {!analysis ? (
          <div className="alert-warn">분석 결과가 없습니다. 다시 분석을 실행하세요.</div>
        ) : (
          <>
            <DraftNotice show={analysis.uses_draft_standards} />
            <Card
              title="분석 요약"
              actions={
                <ActionForm action={rerunAnalysisAction.bind(null, id)}>
                  <SubmitButton className="btn-secondary btn-sm">다시 분석</SubmitButton>
                </ActionForm>
              }
            >
              <AnalysisSummary a={analysis} />
            </Card>
            <Card title="기능별 결과">
              <FindingsTable a={analysis} />
              {notes.length > 0 && (
                <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">
                  {notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-slate-500">
                판정은 선별 참고 기준과의 비교이며 진단이 아닙니다. 근육량 측정 없이 근감소증을 판정하지 않습니다.
              </p>
            </Card>
          </>
        )}

        {diffs.length > 0 && (
          <div className="alert-warn">
            <p className="font-medium">사전평가와 측정 프로토콜이 다릅니다. 해당 지표는 사전·사후 비교와 통계에서 제외됩니다.</p>
            <ul className="mt-1 list-disc pl-5">
              {diffs.map((d) => (
                <li key={d.type_code + d.label}>
                  {nameOf(d.type_code)} {d.label}: {d.before || "—"} → {d.after || "—"}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Card title="원자료 및 측정 조건">
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>평가 항목</th>
                  <th>상태</th>
                  <th>대표값</th>
                  <th>원자료</th>
                  <th>측정 조건</th>
                  <th>버전</th>
                </tr>
              </thead>
              <tbody>
                {ITEM_DEFS.filter((d) => results.some((r) => r.type_code === d.code)).map((d) => {
                  const r = results.find((x) => x.type_code === d.code)!;
                  return (
                    <tr key={r.id}>
                      <td className="font-medium">{d.name}</td>
                      <td>
                        <Badge tone={r.status === "completed" ? "green" : "gray"}>{RESULT_STATUS_LABELS[r.status]}</Badge>
                      </td>
                      <td className="tabular-nums">{r.value ?? "—"}</td>
                      <td className="text-xs text-slate-600">
                        {Object.entries(r.details)
                          .filter(([k]) => k !== "value")
                          .map(([k, v]) => `${d.fields.find((f) => f.key === k)?.label ?? (k === "computed" ? "자동 계산" : k)}: ${fmtDetail(v)}`)
                          .join(" · ") || "—"}
                      </td>
                      <td className="text-xs text-slate-600">
                        {Object.entries(r.protocol)
                          .map(([k, v]) => `${d.fields.find((f) => f.key === k)?.label ?? (k === "edit_reason" ? "수정 사유" : k)}: ${fmtDetail(v)}`)
                          .join(" · ") || "—"}
                      </td>
                      <td className="tabular-nums">v{r.version}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(history.data ?? []).length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-700">이전 버전 {history.data!.length}건 (ASM-010)</summary>
              <table className="tbl mt-2">
                <thead>
                  <tr>
                    <th>항목</th>
                    <th>버전</th>
                    <th>상태</th>
                    <th>값</th>
                    <th>기록 시각</th>
                  </tr>
                </thead>
                <tbody>
                  {history.data!.map((h) => (
                    <tr key={h.id}>
                      <td>{nameOf(h.type_code)}</td>
                      <td>v{h.version}</td>
                      <td>{RESULT_STATUS_LABELS[h.status]}</td>
                      <td className="tabular-nums">{h.value ?? "—"}</td>
                      <td className="tabular-nums">{new Date(h.created_at).toLocaleString("ko-KR")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </Card>

        <Card title="담당자 의견 (결과지에 표시)">
          <ActionForm action={saveCommentAction.bind(null, id)} className="space-y-3">
            <textarea name="staff_comment" rows={4} defaultValue={session.staff_comment ?? ""} className="input" />
            <SubmitButton className="btn-secondary">의견 저장</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
