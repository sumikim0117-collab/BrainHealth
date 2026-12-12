import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { ATTENDANCE_LABELS, DIFFICULTY_LABELS, PROGRAM_MEMBER_STATUS_LABELS, fmtDate } from "@/lib/labels";
import { addExerciseLogAction, addProgramMembersAction, saveAttendanceAction, updateParticipantAction } from "../actions";

export default async function ProgramDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { id } = await params;
  const { date } = await searchParams;
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const { data: program } = await db.from("programs").select("*").eq("id", id).maybeSingle();
  if (!program) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const sessionDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;

  const [{ data: participants }, { data: allMembers }, { data: attendance }, { data: logs }, { data: library }] = await Promise.all([
    db.from("program_members").select("id, status, joined_at, drop_reason, members(id, name, member_no)").eq("program_id", id).order("joined_at"),
    db.from("members").select("id, name, member_no").eq("status", "active").order("name"),
    db.from("attendance").select("program_member_id, session_date, status").eq("program_id", id),
    db
      .from("exercise_logs")
      .select("id, log_date, performed, duration_min, repetitions, rpe, difficulty, pain, note, members(name), exercise_library(name)")
      .eq("program_id", id)
      .order("log_date", { ascending: false })
      .limit(30),
    db.from("exercise_library").select("id, name, subcategory").neq("approval_status", "retired").order("name"),
  ]);

  type P = { id: string; status: string; joined_at: string; drop_reason: string | null; members: { id: string; name: string; member_no: string } };
  const parts = (participants ?? []) as unknown as P[];
  const assigned = new Set(parts.map((p) => p.members.id));
  const available = (allMembers ?? []).filter((m) => !assigned.has(m.id));
  const att = attendance ?? [];
  const sessionDates = [...new Set(att.map((a) => a.session_date))].sort();
  const todays = new Map(att.filter((a) => a.session_date === sessionDate).map((a) => [a.program_member_id, a.status]));

  return (
    <>
      <PageHeader
        title={program.name}
        description={`${fmtDate(program.start_date)} ~ ${fmtDate(program.end_date)}${program.description ? ` · ${program.description}` : ""}`}
        back={{ href: "/programs", label: "프로그램 목록" }}
        actions={
          <Link href={`/statistics?program=${id}`} className="btn-secondary">
            성과분석
          </Link>
        }
      />
      <div className="space-y-4">
        <Card title={`참여 회원 (${parts.length}명) · PRG-002`}>
          {parts.length === 0 ? (
            <Empty>배정된 회원이 없습니다.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>회원</th>
                    <th>배정일</th>
                    <th className="text-right">출석률</th>
                    <th>참여 상태</th>
                  </tr>
                </thead>
                <tbody>
                  {parts.map((p) => {
                    const rows = att.filter((a) => a.program_member_id === p.id);
                    const present = rows.filter((a) => a.status === "present").length;
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/members/${p.members.id}`} className="link">
                            {p.members.name}
                          </Link>{" "}
                          <span className="text-slate-400">({p.members.member_no})</span>
                        </td>
                        <td className="tabular-nums">{fmtDate(p.joined_at)}</td>
                        <td className="text-right tabular-nums">
                          {rows.length ? `${Math.round((present / rows.length) * 100)}% (${present}/${rows.length})` : "—"}
                        </td>
                        <td>
                          <ActionForm action={updateParticipantAction.bind(null, id, p.id)} className="flex flex-wrap items-center gap-2">
                            <select name="status" defaultValue={p.status} className="input !w-28 !min-h-8 !py-1 text-xs">
                              {Object.entries(PROGRAM_MEMBER_STATUS_LABELS).map(([v, l]) => (
                                <option key={v} value={v}>
                                  {l}
                                </option>
                              ))}
                            </select>
                            <input name="drop_reason" defaultValue={p.drop_reason ?? ""} placeholder="탈락 사유" className="input !w-32 !min-h-8 !py-1 text-xs" />
                            <SubmitButton className="btn-secondary btn-sm">변경</SubmitButton>
                          </ActionForm>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {available.length > 0 && (
            <ActionForm action={addProgramMembersAction.bind(null, id)} className="mt-4 border-t border-slate-100 pt-4" resetOnSuccess>
              <p className="label">회원 배정</p>
              <div className="mb-3 grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-3">
                {available.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="member_id" value={m.id} className="h-4 w-4" />
                    {m.name} <span className="text-slate-400">({m.member_no})</span>
                  </label>
                ))}
              </div>
              <SubmitButton className="btn-secondary">선택 회원 배정</SubmitButton>
            </ActionForm>
          )}
        </Card>

        <Card title="출석 관리 (PRG-003)">
          <form className="mb-3 flex flex-wrap items-end gap-2">
            <Field label="회차 날짜">
              <input type="date" name="date" defaultValue={sessionDate} className="input" />
            </Field>
            <button className="btn-secondary">불러오기</button>
          </form>
          {parts.filter((p) => p.status !== "dropped").length === 0 ? (
            <Empty>출석을 기록할 참여 회원이 없습니다.</Empty>
          ) : (
            <ActionForm action={saveAttendanceAction.bind(null, id)} className="space-y-3">
              <input type="hidden" name="session_date" value={sessionDate} />
              <table className="tbl">
                <thead>
                  <tr>
                    <th>회원</th>
                    {Object.values(ATTENDANCE_LABELS).map((l) => (
                      <th key={l} className="text-center">
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parts
                    .filter((p) => p.status !== "dropped")
                    .map((p) => (
                      <tr key={p.id}>
                        <td>{p.members.name}</td>
                        {Object.keys(ATTENDANCE_LABELS).map((s) => (
                          <td key={s} className="text-center">
                            <input
                              type="radio"
                              name={`att_${p.id}`}
                              value={s}
                              defaultChecked={todays.get(p.id) === s}
                              className="h-5 w-5"
                              aria-label={`${p.members.name} ${ATTENDANCE_LABELS[s]}`}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
              <SubmitButton>{sessionDate} 출석 저장</SubmitButton>
            </ActionForm>
          )}
          {sessionDates.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              기록된 회차 {sessionDates.length}회: {sessionDates.slice(-8).join(", ")}
              {sessionDates.length > 8 && " …"}
            </p>
          )}
        </Card>

        <Card title="운동 수행·반응 기록 (PRG-004, PRG-005)">
          {parts.length > 0 && (
            <ActionForm action={addExerciseLogAction.bind(null, id)} className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" resetOnSuccess>
              <Field label="회원">
                <select name="member_id" required className="input">
                  <option value="">선택</option>
                  {parts.map((p) => (
                    <option key={p.id} value={p.members.id}>
                      {p.members.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="운동">
                <select name="exercise_id" className="input">
                  <option value="">전체 세션</option>
                  {(library ?? []).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="수행일">
                <input type="date" name="log_date" defaultValue={sessionDate} required className="input" />
              </Field>
              <Field label="수행 여부">
                <select name="performed" defaultValue="yes" className="input">
                  <option value="yes">수행</option>
                  <option value="no">미수행</option>
                </select>
              </Field>
              <Field label="시간(분)">
                <input type="number" name="duration_min" min={0} max={300} className="input" />
              </Field>
              <Field label="반복 횟수">
                <input type="number" name="repetitions" min={0} max={1000} className="input" />
              </Field>
              <Field label="자각운동강도 (0–10)">
                <input type="number" name="rpe" min={0} max={10} className="input" />
              </Field>
              <Field label="통증 (0–10)">
                <input type="number" name="pain" min={0} max={10} className="input" />
              </Field>
              <Field label="체감 난이도">
                <select name="difficulty" defaultValue="" className="input">
                  <option value="">—</option>
                  {Object.entries(DIFFICULTY_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="메모" className="sm:col-span-2">
                <input name="note" className="input" />
              </Field>
              <div className="flex items-end">
                <SubmitButton>기록 저장</SubmitButton>
              </div>
            </ActionForm>
          )}
          {(logs ?? []).length === 0 ? (
            <Empty>운동 수행 기록이 없습니다.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>날짜</th>
                    <th>회원</th>
                    <th>운동</th>
                    <th>수행</th>
                    <th className="text-right">시간</th>
                    <th className="text-right">RPE</th>
                    <th>난이도</th>
                    <th className="text-right">통증</th>
                  </tr>
                </thead>
                <tbody>
                  {(logs ?? []).map((l) => (
                    <tr key={l.id}>
                      <td className="tabular-nums">{fmtDate(l.log_date)}</td>
                      <td>{(l.members as unknown as { name: string } | null)?.name}</td>
                      <td>{(l.exercise_library as unknown as { name: string } | null)?.name ?? "전체 세션"}</td>
                      <td>{l.performed ? <Badge tone="green">수행</Badge> : <Badge>미수행</Badge>}</td>
                      <td className="text-right tabular-nums">{l.duration_min ?? "—"}</td>
                      <td className="text-right tabular-nums">{l.rpe ?? "—"}</td>
                      <td>{l.difficulty ? DIFFICULTY_LABELS[l.difficulty] : "—"}</td>
                      <td className="text-right tabular-nums">{l.pain != null && l.pain >= 5 ? <Badge tone="red">{l.pain}</Badge> : l.pain ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
