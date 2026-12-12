import "server-only";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { SUBCATEGORY_LABELS } from "@/lib/engines/recommend";
import { PLAN_STATUS_LABELS, POSITION_LABELS, SLOT_LABELS, fmtDate } from "@/lib/labels";
import type { MemberRow } from "@/lib/data/members";
import type { PlanItemRow, PlanRow } from "@/lib/data/plans";
import { Cell, PdfFooter, PdfHeader, ensureFonts, pdfSafe, s } from "./common";

/** EXR-010: 운동 프로그램 출력 */
export function PlanReportPdf({
  orgName,
  member,
  plan,
  items,
  approverName,
  logo,
}: {
  orgName: string;
  member: MemberRow;
  plan: PlanRow;
  items: PlanItemRow[];
  approverName: string | null;
  logo: Buffer | null;
}) {
  ensureFonts();
  return (
    <Document title={`운동 프로그램 ${member.name}`} author={orgName}>
      <Page size="A4" style={s.page}>
        <PdfHeader orgName={orgName} title="맞춤 운동 프로그램" logo={logo} />
        {plan.status !== "approved" && <Text style={s.watermark}>승인 전 초안</Text>}
        <View style={s.infoGrid}>
          {[
            ["이름", `${member.name} (${member.member_no})`],
            ["관리 유형", plan.function_type ? `TYPE ${plan.function_type}` : "—"],
            ["목표", plan.goal ?? "—"],
            ["기간", `${plan.duration_weeks}주 · 주 ${plan.sessions_per_week}회`],
            ["상태", PLAN_STATUS_LABELS[plan.status]],
            ["승인", plan.approved_at ? `${approverName ?? ""} ${fmtDate(plan.approved_at)}` : "—"],
            ["생성일", fmtDate(plan.created_at)],
            ["규칙 버전", plan.rule_version ?? "—"],
          ].map(([l, v]) => (
            <View key={l} style={s.infoCell}>
              <Text style={s.infoLabel}>{l}</Text>
              <Text>{v}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h2}>운동 구성</Text>
        <View style={s.table}>
          <View style={s.tr}>
            <Cell w="11%" head>구성</Cell>
            <Cell w="33%" head>운동</Cell>
            <Cell w="8%" head align="center">세트</Cell>
            <Cell w="8%" head align="center">반복</Cell>
            <Cell w="8%" head align="center">시간</Cell>
            <Cell w="14%" head>강도</Cell>
            <Cell w="18%" head>주의사항</Cell>
          </View>
          {items.map((it) => {
            const ex = it.exercise_library;
            return (
              <View key={it.id} style={s.tr} wrap={false}>
                <Cell w="11%">{SLOT_LABELS[it.slot]}</Cell>
                <View style={[s.td, { width: "33%" }]}>
                  <Text style={{ fontWeight: "bold" }}>{ex?.name}</Text>
                  <Text style={s.small}>
                    {SUBCATEGORY_LABELS[ex?.subcategory ?? ""] ?? ""} · {POSITION_LABELS[ex?.position ?? ""]} · 난이도 {ex?.difficulty_level}
                  </Text>
                  {ex?.description ? <Text style={s.small}>{ex.description}</Text> : null}
                  {ex?.cognitive_task ? <Text style={s.small}>인지과제: {ex.cognitive_task}</Text> : null}
                  {it.note ? <Text style={s.small}>메모: {it.note}</Text> : null}
                </View>
                <Cell w="8%" align="center">{it.sets ?? "—"}</Cell>
                <Cell w="8%" align="center">{it.repetition ?? "—"}</Cell>
                <Cell w="8%" align="center">{it.duration_min ? `${it.duration_min}분` : "—"}</Cell>
                <Cell w="14%">{it.intensity ?? "—"}</Cell>
                <Cell w="18%">{ex?.safety_condition ?? "—"}</Cell>
              </View>
            );
          })}
        </View>

        {plan.staff_note && (
          <>
            <Text style={s.h2}>담당자 메모</Text>
            <View style={s.box}>
              <Text>{pdfSafe(plan.staff_note)}</Text>
            </View>
          </>
        )}
        <Text style={[s.warn, { marginTop: 10 }]}>
          운동 중 통증, 어지럼, 숨이 심하게 차는 증상이 있으면 즉시 중단하고 담당자에게 알리세요. 운동 강도와 운동량은 담당자가 건강
          상태를 검토해 조정합니다.
        </Text>
        <PdfFooter notice="본 프로그램은 규칙 기반 추천 후 담당자가 검토한 건강증진 운동 계획이며 의학적 치료가 아닙니다." />
      </Page>
    </Document>
  );
}
