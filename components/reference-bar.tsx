/**
 * 측정값과 참고 기준선을 한 축에 표시 (RPT-002).
 * 단일 계열이라 범례 없이 축 라벨로 읽는다. 상태는 색이 아닌 별도 텍스트 배지로 표시한다.
 */
export function ReferenceBar({
  value,
  cutoff,
  unit,
  decimals = 1,
}: {
  value: number | null;
  cutoff?: number | null;
  unit: string;
  decimals?: number;
}) {
  if (value === null) return <span className="text-xs text-slate-400">값 없음</span>;
  if (cutoff == null) return <span className="text-xs text-slate-400">기준선 없음</span>;
  const max = Math.max(value, cutoff ?? 0) * 1.25 || 1;
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  const label = `측정값 ${value.toFixed(decimals)} ${unit}` + (cutoff != null ? ` · 참고 기준 ${cutoff} ${unit}` : "");
  return (
    <div className="w-full min-w-40" title={label} role="img" aria-label={label}>
      <div className="relative h-5">
        <div className="absolute inset-y-1.5 left-0 right-0 rounded-full bg-slate-100" />
        <div className="absolute inset-y-1.5 left-0 rounded-r bg-slate-500" style={{ width: pct(value) }} />
        {cutoff != null && (
          <div className="absolute inset-y-0 w-0.5 bg-slate-900" style={{ left: pct(cutoff) }} aria-hidden />
        )}
      </div>
      {cutoff != null && (
        <div className="relative h-4 text-[10px] text-slate-500">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: pct(cutoff) }}>
            기준 {cutoff}
          </span>
        </div>
      )}
    </div>
  );
}
