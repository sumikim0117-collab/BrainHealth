import "server-only";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { ageAt, FUNCTION_TYPE_LABELS, type Finding, type FunctionType, type SafetyFlag } from "@/lib/engines/analysis";
import { DOMAIN_LABELS, METRIC_ORDER, METRICS, formatMetric } from "@/lib/engines/metrics";
import { MANAGEMENT_DIRECTION, SESSION_TYPE_LABELS, SEX_LABELS, SLOT_LABELS, STATUS_LABELS_FUNCTIONAL, fmtDate } from "@/lib/labels";
import type { loadIndividualReport } from "@/lib/data/reports";
import { Cell, PdfBar, PdfFooter, PdfHeader, ensureFonts, pdfSafe, s } from "./common";

type Data = NonNullable<Awaited<ReturnType<typeof loadIndividualReport>>>;
const CMP: Record<string, string> = { lt: "미만", le: "이하", gt: "초과", ge: "이상" };

/** RPT-001~007: A4 개인 결과지. 통합 점수·레이더 차트는 넣지 않는다. */
export function IndividualReportPdf({ d, logo }: { d: Data; logo: Buffer | null }) {
  ensureFonts();
  const { member, session, analysis: a } = d;
  const findings = (a?.findings ?? {}) as Record<string, Finding>;
  const rows = METRIC_ORDER.filter((c) => findings[c] && !(findings[c].status === "no_value" && (c === "MOCA" || c === "CIST")));
  const age = ageAt(member.birth_date, session.assessed_at);

  return (
    <Document title={`평가 결과지 ${member.name} ${session.assessed_at}`} author={d.org.name}>
      <Page size="A4" style={s.page}>
        <PdfHeader orgName={d.org.name} title="브레인 헬스 평가 결과지" logo={logo} />

        <View style={s.infoGrid}>
          {[
            ["이름", member.name],
            ["회원번호", member.member_no],
            ["성별·연령", `${SEX_LABELS[member.sex]} · ${age}세`],
            ["평가일", `${fmtDate(session.assessed_at)} (${SESSION_TYPE_LABELS[session.session_type]})`],
            ["교육연수", member.education_years != null ? `${member.education_years}년` : "—"],
            ["신장·체중", `${member.height_cm ?? "—"} cm · ${member.weight_kg ?? "—"} kg`],
            ["담당강사", d.assessorName ?? "—"],
            ["기관", d.org.name],
          ].map(([l, v]) => (
            <View key={l} style={s.infoCell}>
              <Text style={s.infoLabel}>{l}</Text>
              <Text>{v}</Text>
            </View>
          ))}
        </View>

        {!a ? (
          <Text style={s.warn}>분석 결과가 없습니다.</Text>
        ) : (
          <>
            <Text style={s.h2}>기능 요약</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {[
                ["인지기능", STATUS_LABELS_FUNCTIONAL[a.cognitive_status]],
                ["신체기능", STATUS_LABELS_FUNCTIONAL[a.physical_status]],
                ["관리 유형 (운동 추천용)", a.function_type ? FUNCTION_TYPE_LABELS[a.function_type as FunctionType] : "분류 보류"],
              ].map(([l, v]) => (
                <View key={l} style={[s.box, { flex: 1 }]}>
                  <Text style={s.infoLabel}>{l}</Text>
                  <Text style={{ fontSize: 11, fontWeight: "bold" }}>{v}</Text>
                </View>
              ))}
            </View>
            {a.hold_reasons.length > 0 && <Text style={s.warn}>분류 보류: {a.hold_reasons.join(" / ")}</Text>}

            <Text style={s.h2}>기능별 측정 결과와 참고 기준</Text>
            <View style={s.table}>
              <View style={s.tr}>
                <Cell w="20%" head>지표</Cell>
                <Cell w="14%" head align="right">측정값</Cell>
                <Cell w="20%" head>측정값 · 기준선</Cell>
                <Cell w="32%" head>적용 참고 기준</Cell>
                <Cell w="14%" head align="center">판정</Cell>
              </View>
              {rows.map((c) => {
                const f = findings[c];
                const def = METRICS[c];
                return (
                  <View key={c} style={s.tr} wrap={false}>
                    <Cell w="20%">{def.label}</Cell>
                    <Cell w="14%" align="right">{formatMetric(c, f.value)}</Cell>
                    <View style={[s.td, { width: "20%" }]}>
                      <PdfBar value={f.value} cutoff={f.cutoff} />
                    </View>
                    <Cell w="32%">
                      {f.label
                        ? `${f.cutoff} ${def.unit} ${CMP[f.comparison ?? ""]}이면 관리 필요${f.draft ? " *" : ""}`
                        : c === "DUAL_GAIT_SPEED" || c === "COG_DTC"
                          ? "연속형 지표 (변화량으로 관리)"
                          : "적용 가능한 기준 없음"}
                    </Cell>
                    <Cell w="14%" align="center">
                      {f.status === "flagged" ? "관리 필요" : f.status === "ok" ? "양호" : f.status === "no_value" ? "결측" : "—"}
                    </Cell>
                  </View>
                );
              })}
            </View>
            <Text style={[s.small, { marginTop: 3 }]}>
              막대: 측정값 · 세로선: 참고 기준. 미실시 항목은 결측으로 표시합니다. 판정은 선별 참고 기준과의 비교이며 진단이 아닙니다.
              {a.uses_draft_standards ? " * 표시: 전문가 승인 전(초안) 기준." : ""}
            </Text>

            <Text style={s.h2}>관리 우선순위와 관리 방향</Text>
            {a.priorities.length === 0 ? (
              <Text>—</Text>
            ) : (
              a.priorities.map((p, i) => (
                <Text key={p}>
                  {i + 1}. {DOMAIN_LABELS[p as keyof typeof DOMAIN_LABELS]} — {MANAGEMENT_DIRECTION[p]}
                </Text>
              ))
            )}
            {(a.safety_flags as SafetyFlag[]).length > 0 && (
              <View style={s.warn}>
                {(a.safety_flags as SafetyFlag[]).map((f) => (
                  <Text key={f.code}>
                    [{f.level === "hold" ? "추가 상담 필요" : "주의"}] {f.message}
                  </Text>
                ))}
              </View>
            )}

            {d.plan && (
              <>
                <Text style={s.h2}>
                  추천 운동 ({d.plan.plan.duration_weeks}주 · 주 {d.plan.plan.sessions_per_week}회, 담당자 승인)
                </Text>
                {d.plan.items.map((it) => (
                  <Text key={it.id}>
                    · [{SLOT_LABELS[it.slot]}] {it.exercise_library?.name}
                    {it.sets ? ` ${it.sets}세트` : ""}
                    {it.repetition ? ` × ${it.repetition}회` : ""}
                    {it.duration_min ? ` ${it.duration_min}분` : ""}
                  </Text>
                ))}
              </>
            )}
          </>
        )}

        <View wrap={false}>
          <Text style={s.h2}>담당자 의견</Text>
          <View style={[s.box, { minHeight: 36 }]}>
            <Text>{pdfSafe(session.staff_comment ?? "")}</Text>
          </View>
        </View>

        <PdfFooter />
      </Page>
    </Document>
  );
}
