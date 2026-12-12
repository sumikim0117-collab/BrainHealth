import { notFound } from "next/navigation";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { logAccess } from "@/lib/audit";
import { requireOrgUser } from "@/lib/auth/context";
import { getCurrentAnalysis, getCurrentResults, loadStandards } from "@/lib/data/assessments";
import { getMember } from "@/lib/data/members";
import { allowDraft } from "@/lib/env";
import { METRIC_ORDER, METRICS, formatMetric } from "@/lib/engines/metrics";
import { compareProtocols, mismatchedMetrics } from "@/lib/engines/protocol";
import { SESSION_TYPE_LABELS, fmtDate } from "@/lib/labels";

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ followup?: string }>;
}) {
  const { id } = await params;
  const { followup } = await searchParams;
  const ctx = await requireOrgUser();
  const db = ctx.supabase;
  const member = await getMember(db, id);
  if (!member) notFound();

  const { data: followups } = await db
    .from("assessment_sessions")
    .select("id, session_type, assessed_at, baseline_session_id")
    .eq("member_id", id)
    .in("session_type", ["mid", "post"])
    .not("baseline_session_id", "is", null)
    .order("assessed_at", { ascending: false });

  const selected = (followups ?? []).find((f) => f.id === followup) ?? followups?.[0];
  if (!selected) {
    return (
      <>
        <PageHeader title="사전·사후 비교" back={{ href: `/members/${id}`, label: member.name }} />
        <Card>
          <Empty>사전평가와 연결된 중간·사후 평가가 없습니다.</Empty>
        </Card>
      </>
    );
  }
  await logAccess(db, "select", "assessment_sessions", selected.id, { view: "pre_post_compare" });

  const [preA, postA, preR, postR, standards, preSession] = await Promise.all([
    getCurrentAnalysis(db, selected.baseline_session_id!),
    getCurrentAnalysis(db, selected.id),
    getCurrentResults(db, selected.baseline_session_id!),
    getCurrentResults(db, selected.id),
    loadStandards(db),
    db.from("assessment_sessions").select("assessed_at").eq("id", selected.baseline_session_id!).single(),
  ]);
  const diffs = compareProtocols(preR, postR);
  const excluded = mismatchedMetrics(diffs);
  const change = (code: string) =>
    standards
      .filter((s) => s.metric_code === code && (s.mdc !== null || s.mcid !== null))
      .filter((s) => s.validation_status === "approved" || (allowDraft() && s.validation_status === "draft"))[0];

  return (
    <>
      <PageHeader
        title={`사전·사후 비교 — ${member.name}`}
        description={`사전 ${fmtDate(preSession.data?.assessed_at)} → ${SESSION_TYPE_LABELS[selected.session_type]} ${fmtDate(selected.assessed_at)}`}
        back={{ href: `/members/${id}`, label: member.name }}
      />
      {(followups ?? []).length > 1 && (
        <form className="mb-4 flex gap-2">
          <select name="followup" defaultValue={selected.id} className="input max-w-xs">
            {(followups ?? []).map((f) => (
              <option key={f.id} value={f.id}>
                {SESSION_TYPE_LABELS[f.session_type]} {fmtDate(f.assessed_at)}
              </option>
            ))}
          </select>
          <button className="btn-secondary">비교</button>
        </form>
      )}
      <Card>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>지표</th>
                <th className="text-right">사전</th>
                <th className="text-right">사후</th>
                <th className="text-right">변화량</th>
                <th className="text-right">변화율</th>
                <th>방향</th>
                <th>변화 기준 (MDC·MCID)</th>
              </tr>
            </thead>
            <tbody>
              {METRIC_ORDER.map((code) => {
                const def = METRICS[code];
                const a = preA?.metrics[code] ?? null;
                const b = postA?.metrics[code] ?? null;
                if (a === null && b === null) return null;
                const mismatch = excluded.has(code);
                const d = a !== null && b !== null ? b - a : null;
                const improved = d === null ? null : def.direction * d;
                const std = change(code);
                return (
                  <tr key={code} className={mismatch ? "opacity-50" : ""}>
                    <td className="font-medium">{def.label}</td>
                    <td className="text-right tabular-nums">{formatMetric(code, a)}</td>
                    <td className="text-right tabular-nums">{formatMetric(code, b)}</td>
                    <td className="text-right tabular-nums">
                      {d === null ? "—" : `${d > 0 ? "+" : ""}${d.toFixed(def.decimals + 1)}`}
                    </td>
                    <td className="text-right tabular-nums">{d !== null && a ? `${((d / a) * 100).toFixed(1)}%` : "—"}</td>
                    <td>
                      {mismatch ? (
                        <Badge tone="gray">프로토콜 다름·제외</Badge>
                      ) : improved === null ? (
                        "—"
                      ) : improved > 0 ? (
                        <Badge tone="green">개선 방향</Badge>
                      ) : improved < 0 ? (
                        <Badge tone="amber">저하 방향</Badge>
                      ) : (
                        <Badge>변화 없음</Badge>
                      )}
                    </td>
                    <td className="text-xs text-slate-600">
                      {std && improved !== null && !mismatch ? (
                        <>
                          {std.mdc !== null && <div>MDC {std.mdc}: {Math.abs(d!) >= std.mdc ? "측정오차 이상 변화" : "측정오차 범위"}</div>}
                          {std.mcid !== null && (
                            <div>
                              MCID {std.mcid}: {improved >= std.mcid ? "의미 있는 개선 참고값 도달" : "참고값 미도달"}
                              {std.validation_status === "draft" && " (미승인)"}
                            </div>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          MDC는 측정오차를 넘어선 변화, MCID는 임상적으로 의미 있는 최소 변화의 참고값입니다. 인지검사 점수는 반복검사 학습효과를
          고려해 해석하세요. 비교집단이 없는 개인 변화는 관찰된 변화이며 프로그램 효과를 입증하지 않습니다.
        </p>
      </Card>
    </>
  );
}
