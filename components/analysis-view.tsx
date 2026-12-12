import { Badge } from "@/components/ui";
import { ReferenceBar } from "@/components/reference-bar";
import { FUNCTION_TYPE_LABELS, type Finding, type FunctionType, type SafetyFlag } from "@/lib/engines/analysis";
import { DOMAIN_LABELS, METRIC_ORDER, METRICS, formatMetric, type Domain } from "@/lib/engines/metrics";
import { STATUS_LABELS_FUNCTIONAL } from "@/lib/labels";
import type { AnalysisRow } from "@/lib/data/assessments";

const CMP: Record<string, string> = { lt: "미만", le: "이하", gt: "초과", ge: "이상" };

export function findingBadge(f: Finding | undefined) {
  if (!f || f.status === "no_value") return <Badge tone="gray">결측</Badge>;
  if (f.status === "no_standard") return <Badge tone="gray">기준 없음</Badge>;
  return f.status === "flagged" ? <Badge tone="amber">관리 필요</Badge> : <Badge tone="green">양호</Badge>;
}

export function AnalysisSummary({ a }: { a: AnalysisRow }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">기능 유형 (자체 추천 유형)</p>
          <p className="mt-1 text-lg font-bold">
            {a.function_type ? FUNCTION_TYPE_LABELS[a.function_type as FunctionType] : "분류 보류"}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">인지기능</p>
          <p className="mt-1 text-lg font-bold">{STATUS_LABELS_FUNCTIONAL[a.cognitive_status]}</p>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">신체기능</p>
          <p className="mt-1 text-lg font-bold">{STATUS_LABELS_FUNCTIONAL[a.physical_status]}</p>
        </div>
      </div>

      {a.hold_reasons.length > 0 && (
        <div className="alert-warn">
          <p className="font-medium">분류를 보류했습니다 (ANL-009)</p>
          <ul className="mt-1 list-disc pl-5">
            {a.hold_reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <p className="mb-1 text-sm font-medium">관리 우선순위</p>
        <div className="flex flex-wrap gap-2">
          {a.priorities.length ? (
            a.priorities.map((p, i) => (
              <Badge key={p} tone="brand">
                {i + 1}. {DOMAIN_LABELS[p as Domain | "maintenance"]}
              </Badge>
            ))
          ) : (
            <span className="text-sm text-slate-500">—</span>
          )}
        </div>
      </div>

      {(a.safety_flags as SafetyFlag[]).length > 0 && (
        <div>
          <p className="mb-1 text-sm font-medium">안전성 확인 (ANL-007)</p>
          <ul className="space-y-1 text-sm">
            {(a.safety_flags as SafetyFlag[]).map((f) => (
              <li key={f.code} className="flex items-start gap-2">
                <Badge tone={f.level === "hold" ? "red" : "amber"}>{f.level === "hold" ? "추천 보류" : "주의"}</Badge>
                <span>{f.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function FindingsTable({ a }: { a: AnalysisRow }) {
  const findings = a.findings as Record<string, Finding>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>지표</th>
            <th>측정값</th>
            <th className="w-56">측정값과 참고 기준</th>
            <th>적용 기준 (ANL-008)</th>
            <th>판정</th>
          </tr>
        </thead>
        <tbody>
          {METRIC_ORDER.map((code) => {
            const f = findings[code];
            const def = METRICS[code];
            if (!f || (f.status === "no_value" && (code === "CIST" || code === "MOCA") && a.metrics[code] == null)) {
              // 사용하지 않은 인지검사는 행을 숨긴다
              if (code === "CIST" || code === "MOCA") return null;
            }
            return (
              <tr key={code}>
                <td className="font-medium">{def.label}</td>
                <td className="tabular-nums whitespace-nowrap">{formatMetric(code, f?.value ?? null)}</td>
                <td>
                  <ReferenceBar value={f?.value ?? null} cutoff={f?.cutoff ?? null} unit={def.unit} decimals={def.decimals} />
                </td>
                <td className="text-xs text-slate-600">
                  {f?.label ? (
                    <>
                      {f.label}: {f.cutoff} {def.unit} {CMP[f.comparison ?? ""]}이면 관리 필요
                      <br />
                      <span className="text-slate-400">기준 버전 {f.reference_version}</span>
                      {f.draft && <span className="ml-1 text-amber-700">(전문가 미승인)</span>}
                    </>
                  ) : code === "DUAL_GAIT_SPEED" || code === "COG_DTC" ? (
                    "연속형 지표 (변화량으로 관리)"
                  ) : (
                    "적용 가능한 기준 없음"
                  )}
                </td>
                <td>{findingBadge(f)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
