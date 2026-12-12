import "server-only";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { METRICS } from "@/lib/engines/metrics";
import { interpretDz } from "@/lib/engines/stats";
import { fmtDate } from "@/lib/labels";
import type { ProgramStats } from "@/lib/data/statistics";
import { Cell, PdfFooter, PdfHeader, ensureFonts, s } from "./common";

const f = (v: number | null | undefined, d = 2) => (v == null || Number.isNaN(v) ? "—" : v.toFixed(d));
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const pv = (p: number | null | undefined) => (p == null ? "—" : p < 0.001 ? "<0.001" : p.toFixed(3));

/** STA-012: 기관 성과보고서 */
export function OrgReportPdf({ orgName, stats, logo }: { orgName: string; stats: ProgramStats; logo: Buffer | null }) {
  ensureFonts();
  return (
    <Document title={`기관 성과보고서 ${stats.program.name}`} author={orgName}>
      <Page size="A4" orientation="landscape" style={s.page}>
        <PdfHeader orgName={orgName} title={`프로그램 성과보고서 — ${stats.program.name}`} logo={logo} />
        <Text style={s.small}>
          운영 기간 {fmtDate(stats.program.start_date)} ~ {fmtDate(stats.program.end_date)} · 작성일 {fmtDate(stats.generated_at)}
        </Text>

        <Text style={s.h2}>운영 성과 (STA-011)</Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {[
            ["참여 회원", `${stats.participants}명`],
            ["중도탈락", `${stats.dropped}명`],
            ["사전·사후 대응표본", `${stats.paired_members}명`],
            ["출석률", pct(stats.attendance_rate)],
            ["운동 수행률", pct(stats.performance_rate)],
            ["완료율", pct(stats.completion_rate)],
          ].map(([l, v]) => (
            <View key={l} style={[s.box, { flex: 1 }]}>
              <Text style={s.infoLabel}>{l}</Text>
              <Text style={{ fontSize: 13, fontWeight: "bold" }}>{v}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h2}>사전·사후 변화와 효과크기</Text>
        <View style={s.table}>
          <View style={s.tr}>
            <Cell w="15%" head>지표 (단위)</Cell>
            <Cell w="5%" head align="right">n</Cell>
            <Cell w="12%" head align="right">사전 M (SD)</Cell>
            <Cell w="12%" head align="right">사후 M (SD)</Cell>
            <Cell w="16%" head align="right">평균 변화 [95% CI]</Cell>
            <Cell w="11%" head align="right">dz</Cell>
            <Cell w="7%" head align="right">p (t)</Cell>
            <Cell w="7%" head align="right">p (W)</Cell>
            <Cell w="15%" head>비고</Cell>
          </View>
          {stats.metrics.map((m) => {
            const r = m.result;
            const d = METRICS[m.metric];
            const dec = d.decimals + 1;
            return (
              <View key={m.metric} style={s.tr} wrap={false}>
                <Cell w="15%">
                  {d.label} ({d.unit}, {d.direction === 1 ? "↑" : "↓"} 양호)
                </Cell>
                <Cell w="5%" align="right">{r.n}</Cell>
                <Cell w="12%" align="right">{`${f(r.pre.mean, dec)} (${f(r.pre.sd, dec)})`}</Cell>
                <Cell w="12%" align="right">{`${f(r.post.mean, dec)} (${f(r.post.sd, dec)})`}</Cell>
                <Cell w="16%" align="right">{`${f(r.mean_change, dec)}${r.ci95 ? ` [${f(r.ci95[0], dec)}, ${f(r.ci95[1], dec)}]` : ""}`}</Cell>
                <Cell w="11%" align="right">{r.dz === null ? "계산 불가" : `${f(r.dz)} (${interpretDz(r.dz)})`}</Cell>
                <Cell w="7%" align="right">{pv(r.p_ttest)}</Cell>
                <Cell w="7%" align="right">{pv(r.wilcoxon?.p)}</Cell>
                <Cell w="15%">
                  {[r.unavailable_reason, m.excluded_protocol ? `프로토콜 다름 ${m.excluded_protocol}명 제외` : null, m.missing ? `결측 ${m.missing}명` : null]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </Cell>
              </View>
            );
          })}
        </View>
        {stats.metrics.length === 0 && <Text style={s.warn}>분석할 사전·사후 대응 자료가 없습니다.</Text>}

        <Text style={s.h2}>분석 방법과 해석 주의</Text>
        <Text>· 분석 대상: 프로그램 참여 회원 중 사전평가와 연결된 사후평가가 있고 측정 프로토콜이 같은 대응표본만 포함 (분석 대상 {stats.paired_members}명 / 참여 {stats.participants}명).</Text>
        <Text>· 효과크기: 대응표본 Cohen&apos;s dz = mean(D) / SD(D), D = 방향 × (사후 - 사전). 높을수록 양호한 지표는 방향 +1, 낮을수록 양호한 지표(시간, DTC)는 방향 -1을 적용하므로 dz가 양수이면 개선입니다. 검정: Paired t-test, Wilcoxon signed-rank (양측).</Text>
        <Text>· 효과크기 0.2·0.5·0.8은 관례적 해석 참고값이며 임상적 의미를 보장하지 않습니다. 대응표본 dz는 독립집단 효과크기와 직접 비교하지 않습니다.</Text>
        <Text>· 비교집단 없는 사전·사후 분석은 관찰된 변화이며, 인과적 중재 효과 또는 치매 예방을 입증하지 않습니다. 결측·중도탈락 회원은 분석에서 제외되었습니다.</Text>
        {stats.uses_draft && <Text style={s.warn}>전문가 승인 전(초안) 변화 기준이 포함되어 있습니다.</Text>}

        <PdfFooter notice="본 보고서는 기관 운영 성과 관리를 위한 자료이며 의학적 진단·치료 효과를 입증하지 않습니다." />
      </Page>
    </Document>
  );
}
