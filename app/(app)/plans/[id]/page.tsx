import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, DraftNotice, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getLatestHealth, getMember } from "@/lib/data/members";
import { getPlan, loadLibrary, planRationale } from "@/lib/data/plans";
import { allowDraft } from "@/lib/env";
import { RESTRICTION_TAG_LABELS, SUBCATEGORY_LABELS } from "@/lib/engines/recommend";
import { PLAN_STATUS_LABELS, POSITION_LABELS, SLOT_LABELS, fmtDate } from "@/lib/labels";
import { addPlanItemAction, approvePlanAction, removePlanItemAction, updatePlanItemsAction } from "../actions";

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const found = await getPlan(db, id);
  if (!found) notFound();
  const { plan, items } = found;
  const [member, health, library, analysisRes] = await Promise.all([
    getMember(db, plan.member_id),
    getLatestHealth(db, plan.member_id),
    loadLibrary(db),
    plan.analysis_id
      ? db.from("analysis_results").select("session_id, assessment_sessions(assessed_at)").eq("id", plan.analysis_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const basedOn = analysisRes.data as { session_id: string; assessment_sessions: { assessed_at: string } } | null;

  // PRG-008: 이 프로그램 이후의 재평가가 있으면 업데이트 안내
  const { data: newer } = basedOn
    ? await db
        .from("assessment_sessions")
        .select("id, assessed_at")
        .eq("member_id", plan.member_id)
        .gt("assessed_at", basedOn.assessment_sessions.assessed_at)
        .order("assessed_at", { ascending: false })
        .limit(1)
    : { data: [] };

  const { rationale, warnings } = planRationale(plan);
  const restricted = new Set(health?.restriction_tags ?? []);
  const usable = library.filter((e) => e.approval_status === "approved" || (allowDraft() && e.approval_status === "draft"));
  const editable = plan.status !== "archived";

  return (
    <>
      <PageHeader
        title={`운동 프로그램 — ${member?.name ?? ""}`}
        description={`TYPE ${plan.function_type ?? "—"} · ${plan.goal ?? ""} · ${plan.duration_weeks}주 · 주 ${plan.sessions_per_week}회 · 생성 ${fmtDate(plan.created_at)}`}
        back={{ href: member ? `/members/${member.id}` : "/plans", label: member?.name ?? "목록" }}
        actions={
          <>
            <Badge tone={plan.status === "approved" ? "green" : plan.status === "draft" ? "amber" : "gray"}>{PLAN_STATUS_LABELS[plan.status]}</Badge>
            <a href={`/api/reports/plan/${id}`} className="btn-secondary">
              프로그램 PDF
            </a>
          </>
        }
      />
      <div className="space-y-4">
        <DraftNotice show={plan.uses_draft_content} what="추천 규칙·운동 콘텐츠" />
        {newer && newer.length > 0 && plan.status !== "archived" && (
          <div className="alert-info flex flex-wrap items-center justify-between gap-2">
            <span>{fmtDate(newer[0].assessed_at)} 재평가 결과가 있습니다. 재평가 기준으로 운동계획을 업데이트할 수 있습니다.</span>
            <Link href={`/plans/new?session=${newer[0].id}&supersedes=${id}`} className="btn-secondary btn-sm">
              재평가 기반 새 프로그램
            </Link>
          </div>
        )}

        <Card title="추천 근거 (규칙 기반)">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {rationale.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {warnings.length > 0 && (
            <div className="alert-warn mt-3">
              {warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-slate-400">
            규칙 버전 {plan.rule_version ?? "—"}
            {basedOn && (
              <>
                {" · "}
                <Link href={`/assessments/${basedOn.session_id}`} className="link">
                  근거 평가 {fmtDate(basedOn.assessment_sessions.assessed_at)}
                </Link>
              </>
            )}
          </p>
        </Card>

        <Card title="운동 구성 (EXR-006)">
          <ActionForm action={updatePlanItemsAction.bind(null, id)} className="space-y-4">
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>구성</th>
                    <th>운동</th>
                    <th>세트</th>
                    <th>반복</th>
                    <th>시간(분)</th>
                    <th>강도</th>
                    <th>메모</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => {
                    const ex = it.exercise_library;
                    const conflict = ex?.contraindication_tags.filter((t) => restricted.has(t)) ?? [];
                    return (
                      <tr key={it.id}>
                        <td className="whitespace-nowrap">{SLOT_LABELS[it.slot]}</td>
                        <td className="min-w-48">
                          <input type="hidden" name="item_id" value={it.id} />
                          <p className="font-medium">{ex?.name}</p>
                          <p className="text-xs text-slate-500">
                            {SUBCATEGORY_LABELS[ex?.subcategory ?? ""] ?? ex?.subcategory} · 난이도 {ex?.difficulty_level} · {POSITION_LABELS[ex?.position ?? ""]}
                            {ex?.approval_status === "draft" && " · 미승인 콘텐츠"}
                          </p>
                          {ex?.safety_condition && <p className="text-xs text-amber-800">주의: {ex.safety_condition}</p>}
                          {conflict.length > 0 && (
                            <p className="text-xs font-medium text-rose-700">
                              회원 제한사항과 충돌: {conflict.map((t) => RESTRICTION_TAG_LABELS[t]).join(", ")}
                            </p>
                          )}
                        </td>
                        <td>
                          <input name={`sets_${it.id}`} type="number" min={0} max={20} defaultValue={it.sets ?? ""} className="input !w-16" disabled={!editable} />
                        </td>
                        <td>
                          <input name={`rep_${it.id}`} type="number" min={0} max={200} defaultValue={it.repetition ?? ""} className="input !w-20" disabled={!editable} />
                        </td>
                        <td>
                          <input name={`dur_${it.id}`} type="number" min={0} max={120} defaultValue={it.duration_min ?? ""} className="input !w-20" disabled={!editable} />
                        </td>
                        <td>
                          <input name={`int_${it.id}`} defaultValue={it.intensity ?? ""} className="input min-w-28" disabled={!editable} />
                        </td>
                        <td>
                          <input name={`note_${it.id}`} defaultValue={it.note ?? ""} className="input min-w-28" disabled={!editable} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <label className="label">담당자 검토 메모</label>
              <textarea name="staff_note" rows={2} defaultValue={plan.staff_note ?? ""} className="input" disabled={!editable} />
            </div>
            {editable && <SubmitButton className="btn-secondary">구성 저장</SubmitButton>}
          </ActionForm>

          {editable && items.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <span className="text-sm text-slate-500">운동 삭제:</span>
              {items.map((it) => (
                <ActionForm key={it.id} action={removePlanItemAction.bind(null, id, it.id)}>
                  <SubmitButton className="btn-secondary btn-sm" confirm={`${it.exercise_library?.name}을(를) 삭제할까요?`}>
                    {it.exercise_library?.name} ✕
                  </SubmitButton>
                </ActionForm>
              ))}
            </div>
          )}
        </Card>

        {editable && (
          <Card title="운동 추가">
            <ActionForm action={addPlanItemAction.bind(null, id)} className="flex flex-wrap gap-2">
              <select name="exercise_id" required className="input max-w-md">
                <option value="">운동 선택</option>
                {usable.map((e) => {
                  const conflict = e.contraindication_tags.some((t) => restricted.has(t));
                  return (
                    <option key={e.id} value={e.id}>
                      [{SUBCATEGORY_LABELS[e.subcategory] ?? e.subcategory}] {e.name} (난이도 {e.difficulty_level}){conflict ? " ⚠ 제한사항 충돌" : ""}
                    </option>
                  );
                })}
              </select>
              <select name="slot" defaultValue="main" className="input !w-36">
                <option value="warmup">준비운동</option>
                <option value="main">본운동</option>
                <option value="cooldown">정리운동</option>
              </select>
              <SubmitButton className="btn-secondary">추가</SubmitButton>
            </ActionForm>
          </Card>
        )}

        {plan.status === "draft" && (
          <Card title="담당자 최종 검토·승인 (EXR-007)">
            <ActionForm action={approvePlanAction.bind(null, id)} className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="confirm_safety" className="mt-0.5 h-4 w-4" />
                회원의 건강 상태·운동 제한사항·안전 주의사항을 검토했고, 운동 강도와 운동량을 확인했습니다.
              </label>
              <SubmitButton>프로그램 승인</SubmitButton>
            </ActionForm>
          </Card>
        )}
        {plan.status === "approved" && (
          <div className="alert-ok">승인됨 · {plan.approved_at ? new Date(plan.approved_at).toLocaleString("ko-KR") : ""}</div>
        )}
      </div>
    </>
  );
}
