import { Icon } from "@/components/icons";
import { Badge, Card, DraftNotice, Empty, PageHeader, Stat } from "@/components/ui";
import { logAccess } from "@/lib/audit";
import { requireOrgUser } from "@/lib/auth/context";
import { computeProgramStats } from "@/lib/data/statistics";
import { METRICS } from "@/lib/engines/metrics";
import { interpretDz } from "@/lib/engines/stats";

const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(d));
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const pv = (p: number | null | undefined) => (p == null ? "—" : p < 0.001 ? "<0.001" : p.toFixed(3));

export default async function StatisticsPage({ searchParams }: { searchParams: Promise<{ program?: string }> }) {
  const ctx = await requireOrgUser();
  const { program } = await searchParams;
  const { data: programs } = await ctx.supabase.from("programs").select("id, name").order("start_date", { ascending: false });
  const selected = program ?? programs?.[0]?.id;
  const stats = selected ? await computeProgramStats(ctx.supabase, selected) : null;
  if (stats) await logAccess(ctx.supabase, "select", "programs", stats.program.id, { view: "statistics" });

  return (
    <>
      <PageHeader
        title="성과분석"
        description="Effect Size (대응표본 Cohen's dz) 및 기관 성과"
        badge={stats && <Badge tone="brand"><span className="font-mono">대응표본 n={stats.paired_members}</span></Badge>}
        actions={
          stats && (
            <>
              <a href={`/api/statistics/programs/${stats.program.id}?format=csv`} className="btn-secondary">
                <Icon name="download" className="h-4 w-4" />
                CSV 내보내기
              </a>
              <a href={`/api/reports/organization/${stats.program.id}`} className="btn-primary">
                <Icon name="printer" className="h-4 w-4" />
                기관 보고서 PDF
              </a>
            </>
          )
        }
      />
      <form className="mb-4 flex gap-2">
        <select name="program" defaultValue={selected} className="input max-w-md">
          {(programs ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button className="btn-secondary">분석</button>
      </form>

      {!stats ? (
        <Card>
          <Empty>프로그램을 먼저 등록하세요.</Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          <DraftNotice show={stats.uses_draft} what="변화 기준(MDC·MCID)" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat icon="users" label="참여 회원" value={`${stats.participants}명`} sub={`중도탈락 ${stats.dropped}명`} />
            <Stat icon="activity" label="대응표본 확보" value={`${stats.paired_members}명`} sub="사전·사후 평가 모두 완료" />
            <Stat icon="calendar" label="출석률" value={pct(stats.attendance_rate)} sub={`출석 기록 ${stats.attendance_records}건`} />
            <Stat icon="dumbbell" label="운동 수행률" value={pct(stats.performance_rate)} sub={`수행 기록 ${stats.log_records}건`} />
            <Stat icon="check" label="완료율" value={pct(stats.completion_rate)} sub="참여 대비 사후평가 완료" />
          </div>

          <Card title="사전·사후 변화 (STA-001~007)">
            {stats.metrics.length === 0 ? (
              <Empty>분석할 사전·사후 대응 자료가 없습니다. 사후평가 등록 시 사전평가를 연결하세요.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>지표</th>
                      <th className="text-right">n</th>
                      <th className="text-right">사전 평균 (SD)</th>
                      <th className="text-right">사후 평균 (SD)</th>
                      <th className="text-right">평균 변화 [95% CI]</th>
                      <th className="text-right">dz</th>
                      <th className="text-right">p (t)</th>
                      <th className="text-right">p (Wilcoxon)</th>
                      <th>비고</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.metrics.map((m) => {
                      const r = m.result;
                      const d = METRICS[m.metric];
                      const dec = d.decimals + 1;
                      return (
                        <tr key={m.metric}>
                          <td className="font-medium whitespace-nowrap">
                            {d.label} <span className="text-xs text-slate-400">({d.unit}, {d.direction === 1 ? "↑ 양호" : "↓ 양호"})</span>
                          </td>
                          <td className="text-right font-mono text-[13px] tabular-nums">{r.n}</td>
                          <td className="text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                            {f(r.pre.mean, dec)} ({f(r.pre.sd, dec)})
                          </td>
                          <td className="text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                            {f(r.post.mean, dec)} ({f(r.post.sd, dec)})
                          </td>
                          <td className="text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                            {r.mean_change !== null && r.mean_change > 0 ? "+" : ""}
                            {f(r.mean_change, dec)} {r.ci95 && `[${f(r.ci95[0], dec)}, ${f(r.ci95[1], dec)}]`}
                          </td>
                          <td className="text-right font-mono text-[13px] tabular-nums whitespace-nowrap" title={interpretDz(r.dz)}>
                            {f(r.dz, 2)}
                            {r.dz !== null && <span className="ml-1 text-xs text-slate-400">{interpretDz(r.dz)}</span>}
                          </td>
                          <td className="text-right font-mono text-[13px] tabular-nums">{pv(r.p_ttest)}</td>
                          <td className="text-right font-mono text-[13px] tabular-nums">{pv(r.wilcoxon?.p)}</td>
                          <td className="text-xs text-slate-500">
                            {[
                              r.unavailable_reason,
                              m.excluded_protocol ? `프로토콜 다름 ${m.excluded_protocol}명 제외` : null,
                              m.missing ? `결측 ${m.missing}명` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-slate-500">
              <li>dz = 개선 방향으로 맞춘 변화량의 평균 ÷ 표준편차. 낮을수록 양호한 지표(시간, DTC)는 방향을 뒤집어 계산하므로 dz가 양수이면 개선입니다.</li>
              <li>효과크기 0.2·0.5·0.8은 관례적 해석 참고값이며 임상적 의미를 보장하지 않습니다. 대응표본 dz는 독립집단 효과크기와 직접 비교하지 않습니다.</li>
              <li>비교집단 없는 사전·사후 분석은 관찰된 변화이며, 인과적 중재 효과나 치매 예방을 입증하지 않습니다.</li>
            </ul>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="연령별 변화 (STA-009)">
              <GroupTable stats={stats} pick="by_age" />
            </Card>
            <Card title="초기 기능 수준별 변화 (STA-008)">
              <GroupTable stats={stats} pick="by_baseline" />
            </Card>
          </div>

          <Card title="변화 기준 도달 (STA-010)">
            {stats.metrics.filter((m) => m.change_reference).length === 0 ? (
              <Empty>적용 가능한(승인된) MDC·MCID 기준이 없습니다.</Empty>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>지표</th>
                    <th className="text-right">MDC</th>
                    <th className="text-right">MDC 이상 개선</th>
                    <th className="text-right">MCID</th>
                    <th className="text-right">MCID 이상 개선</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.metrics
                    .filter((m) => m.change_reference)
                    .map((m) => (
                      <tr key={m.metric}>
                        <td>
                          {METRICS[m.metric].label}
                          {m.change_reference!.draft && <span className="ml-1 text-xs text-amber-700">(미승인)</span>}
                        </td>
                        <td className="text-right font-mono text-[13px] tabular-nums">{m.change_reference!.mdc ?? "—"}</td>
                        <td className="text-right font-mono text-[13px] tabular-nums">{m.reached_mdc === null ? "—" : `${m.reached_mdc} / ${m.result.n}명`}</td>
                        <td className="text-right font-mono text-[13px] tabular-nums">{m.change_reference!.mcid ?? "—"}</td>
                        <td className="text-right font-mono text-[13px] tabular-nums">{m.reached_mcid === null ? "—" : `${m.reached_mcid} / ${m.result.n}명`}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
            <p className="mt-2 text-xs text-slate-500">MDC는 측정오차를 넘어선 변화, MCID는 임상적으로 의미 있는 최소 변화입니다. 모든 대상군에 동일하게 적용되지 않습니다.</p>
          </Card>
        </div>
      )}
    </>
  );
}

function GroupTable({ stats, pick }: { stats: NonNullable<Awaited<ReturnType<typeof computeProgramStats>>>; pick: "by_age" | "by_baseline" }) {
  const rows = stats.metrics.flatMap((m) => m[pick].map((g) => ({ m, g })));
  if (!rows.length) return <Empty>자료가 없습니다.</Empty>;
  return (
    <div className="max-h-96 overflow-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>지표</th>
            <th>집단</th>
            <th className="text-right">n</th>
            <th className="text-right">평균 변화</th>
            <th className="text-right">dz</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ m, g }) => (
            <tr key={m.metric + g.group}>
              <td>{METRICS[m.metric].label}</td>
              <td>{g.group}</td>
              <td className="text-right font-mono text-[13px] tabular-nums">{g.n}</td>
              <td className="text-right font-mono text-[13px] tabular-nums">{f(g.mean_change, METRICS[m.metric].decimals + 1)}</td>
              <td className="text-right font-mono text-[13px] tabular-nums">{g.dz === null ? "계산 불가" : f(g.dz)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
