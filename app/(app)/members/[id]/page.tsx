import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { logAccess } from "@/lib/audit";
import { requireOrgUser } from "@/lib/auth/context";
import { getConsentStatus, getLatestHealth, getMember } from "@/lib/data/members";
import { ageAt, FUNCTION_TYPE_LABELS, type FunctionType } from "@/lib/engines/analysis";
import { RESTRICTION_TAG_LABELS } from "@/lib/engines/recommend";
import {
  ACTIVITY_LABELS,
  ASSISTIVE_LABELS,
  ATTENDANCE_LABELS,
  MEMBER_STATUS_LABELS,
  PLAN_STATUS_LABELS,
  PROGRAM_MEMBER_STATUS_LABELS,
  SESSION_TYPE_LABELS,
  SEX_LABELS,
  fmtDate,
} from "@/lib/labels";
import { recordConsentAction } from "../actions";

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const member = await getMember(db, id);
  if (!member) notFound();
  await logAccess(db, "select", "members", id, { view: "member_detail" });

  const [health, consent, sessionsRes, plansRes, pmRes, logsRes, staffRes] = await Promise.all([
    getLatestHealth(db, id),
    getConsentStatus(db, id),
    db
      .from("assessment_sessions")
      .select("id, session_type, assessed_at, location, analysis_results(function_type, is_current, hold_reasons)")
      .eq("member_id", id)
      .order("assessed_at", { ascending: false }),
    db.from("exercise_plans").select("id, function_type, duration_weeks, status, created_at, approved_at").eq("member_id", id).order("created_at", { ascending: false }),
    db.from("program_members").select("id, status, joined_at, programs(id, name, start_date, end_date)").eq("member_id", id),
    db
      .from("exercise_logs")
      .select("id, log_date, performed, duration_min, rpe, pain, difficulty, exercise_library(name)")
      .eq("member_id", id)
      .order("log_date", { ascending: false })
      .limit(10),
    member.staff_id ? db.from("users").select("name").eq("id", member.staff_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const pmIds = (pmRes.data ?? []).map((p) => p.id);
  const { data: att } = pmIds.length
    ? await db.from("attendance").select("program_member_id, status").in("program_member_id", pmIds)
    : { data: [] as { program_member_id: string; status: string }[] };

  const today = new Date().toISOString().slice(0, 10);
  const sensitiveOk = consent.sensitive?.granted === true;

  const consentRow = (type: "personal" | "sensitive", label: string) => {
    const c = consent[type];
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-slate-500">{c ? `${c.granted ? "동의" : "철회/미동의"} · ${fmtDate(c.at)}` : "기록 없음"}</p>
        </div>
        <ActionForm action={recordConsentAction.bind(null, id)} className="flex items-center gap-2">
          <input type="hidden" name="consent_type" value={type} />
          <input type="hidden" name="granted" value={c?.granted ? "false" : "true"} />
          <select name="method" className="input !min-h-8 !w-auto !py-1 text-xs" defaultValue="paper">
            <option value="paper">서면</option>
            <option value="tablet">태블릿</option>
            <option value="guardian">보호자</option>
          </select>
          <SubmitButton
            className={c?.granted ? "btn-secondary btn-sm" : "btn-primary btn-sm"}
            confirm={c?.granted ? `${label} 철회를 기록할까요?` : undefined}
          >
            {c?.granted ? "철회 기록" : "동의 기록"}
          </SubmitButton>
        </ActionForm>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title={`${member.name} (${member.member_no})`}
        description={`${SEX_LABELS[member.sex]} · ${ageAt(member.birth_date, today)}세 · ${MEMBER_STATUS_LABELS[member.status]}`}
        back={{ href: "/members", label: "회원 목록" }}
        actions={
          <>
            <Link href={`/members/${id}/edit`} className="btn-secondary">
              정보 수정
            </Link>
            {sensitiveOk && (
              <Link href={`/assessments/new?member=${id}`} className="btn-primary">
                + 신규 평가
              </Link>
            )}
          </>
        }
      />

      {!sensitiveOk && (
        <div className="alert-warn mb-4">민감정보(건강정보) 처리 동의가 없어 건강정보·평가를 입력할 수 없습니다.</div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="기본정보" className="lg:col-span-1">
          <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1.5 text-sm">
            <dt className="text-slate-500">생년월일</dt>
            <dd>{fmtDate(member.birth_date)}</dd>
            <dt className="text-slate-500">신장·체중</dt>
            <dd>
              {member.height_cm ?? "—"} cm · {member.weight_kg ?? "—"} kg
            </dd>
            <dt className="text-slate-500">교육연수</dt>
            <dd>{member.education_years ?? "—"}년</dd>
            <dt className="text-slate-500">인지 불편감</dt>
            <dd>{member.subjective_cognitive_complaint == null ? "미확인" : member.subjective_cognitive_complaint ? "있음" : "없음"}</dd>
            <dt className="text-slate-500">등록일</dt>
            <dd>{fmtDate(member.registered_at)}</dd>
            <dt className="text-slate-500">프로그램</dt>
            <dd>{member.program_label ?? "—"}</dd>
            <dt className="text-slate-500">담당강사</dt>
            <dd>{(staffRes.data as { name: string } | null)?.name ?? "—"}</dd>
          </dl>
        </Card>

        <Card title="개인정보 동의" className="lg:col-span-1">
          {consentRow("personal", "개인정보 수집·이용")}
          {consentRow("sensitive", "민감정보(건강정보) 처리")}
        </Card>

        <Card
          title="건강·안전 정보"
          className="lg:col-span-1"
          actions={
            sensitiveOk && (
              <Link href={`/members/${id}/health`} className="btn-secondary btn-sm">
                갱신
              </Link>
            )
          }
        >
          {!health ? (
            <Empty>입력된 건강정보가 없습니다.</Empty>
          ) : (
            <div className="space-y-2 text-sm">
              {health.requires_medical_review && <Badge tone="red">의료진 확인 필요</Badge>}
              <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1.5">
                <dt className="text-slate-500">기저질환</dt>
                <dd>{health.conditions ?? "—"}</dd>
                <dt className="text-slate-500">복용약물</dt>
                <dd>{health.medications ?? "—"}</dd>
                <dt className="text-slate-500">통증</dt>
                <dd>{health.pain ?? "—"}</dd>
                <dt className="text-slate-500">낙상</dt>
                <dd>
                  {health.fall_history == null ? "미확인" : health.fall_history ? "있음" : "없음"}
                  {health.fall_count_12m != null && ` (12개월 ${health.fall_count_12m}회)`}
                </dd>
                <dt className="text-slate-500">보조기</dt>
                <dd>{ASSISTIVE_LABELS[health.assistive_device ?? "none"]}</dd>
                <dt className="text-slate-500">활동 수준</dt>
                <dd>{health.activity_level ? ACTIVITY_LABELS[health.activity_level] : "—"}</dd>
                <dt className="text-slate-500">운동 제한</dt>
                <dd>
                  {[...health.restriction_tags.map((t) => RESTRICTION_TAG_LABELS[t] ?? t), health.exercise_restrictions]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </dd>
              </dl>
              <p className="text-xs text-slate-400">최종 갱신 {fmtDate(health.created_at)}</p>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card
          title="평가 이력"
          actions={
            <Link href={`/members/${id}/compare`} className="btn-secondary btn-sm">
              사전·사후 비교
            </Link>
          }
        >
          {(sessionsRes.data ?? []).length === 0 ? (
            <Empty>평가 기록이 없습니다.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>평가일</th>
                  <th>유형</th>
                  <th>기능 유형</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(sessionsRes.data ?? []).map((s) => {
                  const an = (s.analysis_results as { function_type: string | null; is_current: boolean }[]).find((a) => a.is_current);
                  return (
                    <tr key={s.id}>
                      <td className="tabular-nums">{fmtDate(s.assessed_at)}</td>
                      <td>{SESSION_TYPE_LABELS[s.session_type]}</td>
                      <td>
                        {an?.function_type ? (
                          FUNCTION_TYPE_LABELS[an.function_type as FunctionType]
                        ) : (
                          <Badge tone="amber">분류 보류</Badge>
                        )}
                      </td>
                      <td className="text-right">
                        <Link href={`/assessments/${s.id}`} className="link">
                          결과 보기
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="운동 프로그램">
          {(plansRes.data ?? []).length === 0 ? (
            <Empty>운동 프로그램이 없습니다. 평가 결과 화면에서 추천을 생성하세요.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>생성일</th>
                  <th>유형</th>
                  <th>기간</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {(plansRes.data ?? []).map((p) => (
                  <tr key={p.id}>
                    <td className="tabular-nums">
                      <Link href={`/plans/${p.id}`} className="link">
                        {fmtDate(p.created_at)}
                      </Link>
                    </td>
                    <td>{p.function_type ? `TYPE ${p.function_type}` : "—"}</td>
                    <td>{p.duration_weeks}주</td>
                    <td>
                      <Badge tone={p.status === "approved" ? "green" : p.status === "draft" ? "amber" : "gray"}>
                        {PLAN_STATUS_LABELS[p.status]}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="프로그램 참여·출석">
          {(pmRes.data ?? []).length === 0 ? (
            <Empty>참여 중인 프로그램이 없습니다.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>프로그램</th>
                  <th>상태</th>
                  <th>출석률</th>
                </tr>
              </thead>
              <tbody>
                {(pmRes.data ?? []).map((pm) => {
                  const rows = (att ?? []).filter((a) => a.program_member_id === pm.id);
                  const present = rows.filter((a) => a.status === "present").length;
                  const prog = pm.programs as unknown as { id: string; name: string } | null;
                  return (
                    <tr key={pm.id}>
                      <td>
                        {prog ? (
                          <Link href={`/programs/${prog.id}`} className="link">
                            {prog.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{PROGRAM_MEMBER_STATUS_LABELS[pm.status]}</td>
                      <td className="tabular-nums">
                        {rows.length ? `${Math.round((present / rows.length) * 100)}% (${present}/${rows.length})` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="hint">출석 상태 표기: {Object.values(ATTENDANCE_LABELS).join(" · ")}</p>
        </Card>

        <Card title="최근 운동 수행 기록">
          {(logsRes.data ?? []).length === 0 ? (
            <Empty>운동 수행 기록이 없습니다.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>운동</th>
                  <th>수행</th>
                  <th>RPE</th>
                  <th>통증</th>
                </tr>
              </thead>
              <tbody>
                {(logsRes.data ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="tabular-nums">{fmtDate(l.log_date)}</td>
                    <td>{(l.exercise_library as unknown as { name: string } | null)?.name ?? "—"}</td>
                    <td>{l.performed ? "수행" : "미수행"}</td>
                    <td className="tabular-nums">{l.rpe ?? "—"}</td>
                    <td className="tabular-nums">{l.pain ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
