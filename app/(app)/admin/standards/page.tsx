import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { requireSystemAdmin } from "@/lib/auth/context";
import type { ReferenceStandard } from "@/lib/engines/analysis";
import { METRICS } from "@/lib/engines/metrics";
import { APPROVAL_LABELS } from "@/lib/labels";
import { saveStandardAction } from "../actions";

const CMP = { lt: "미만", le: "이하", gt: "초과", ge: "이상" } as const;

function StandardForm({ s }: { s?: ReferenceStandard & { note?: string | null } }) {
  return (
    <ActionForm action={saveStandardAction.bind(null, s?.id ?? null)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="지표">
        <select name="metric_code" defaultValue={s?.metric_code ?? "GRIP"} className="input">
          {Object.values(METRICS).map((m) => (
            <option key={m.code} value={m.code}>
              {m.label} ({m.code})
            </option>
          ))}
        </select>
      </Field>
      <Field label="기준명">
        <input name="label" defaultValue={s?.label} required className="input" />
      </Field>
      <Field label="기준 버전">
        <input name="reference_version" defaultValue={s?.reference_version ?? ""} required className="input" />
      </Field>
      <Field label="구분">
        <select name="reference_type" defaultValue={s?.reference_type ?? "screening"} className="input">
          <option value="screening">선별 기준</option>
          <option value="norm">규준</option>
          <option value="change">변화 기준</option>
        </select>
      </Field>
      <Field label="적용 연령 (최소~최대)">
        <div className="flex gap-1">
          <input name="age_min" type="number" defaultValue={s?.age_min ?? ""} className="input" />
          <input name="age_max" type="number" defaultValue={s?.age_max ?? ""} className="input" />
        </div>
      </Field>
      <Field label="성별">
        <select name="sex" defaultValue={s?.sex ?? ""} className="input">
          <option value="">공통</option>
          <option value="M">남성</option>
          <option value="F">여성</option>
        </select>
      </Field>
      <Field label="교육연수 (최소~최대)">
        <div className="flex gap-1">
          <input name="education_min" type="number" defaultValue={s?.education_min ?? ""} className="input" />
          <input name="education_max" type="number" defaultValue={s?.education_max ?? ""} className="input" />
        </div>
      </Field>
      <Field label="기준값 · 조건 (해당 시 관리 필요)">
        <div className="flex gap-1">
          <input name="cutoff_value" type="number" step="any" defaultValue={s?.cutoff_value ?? ""} className="input" />
          <select name="comparison" defaultValue={s?.comparison ?? ""} className="input !w-24">
            <option value="">—</option>
            {Object.entries(CMP).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </Field>
      <Field label="방향">
        <select name="direction" defaultValue={String(s?.direction ?? 1)} className="input">
          <option value="1">높을수록 양호</option>
          <option value="-1">낮을수록 양호</option>
        </select>
      </Field>
      <Field label="MDC · MCID">
        <div className="flex gap-1">
          <input name="mdc" type="number" step="any" defaultValue={s?.mdc ?? ""} placeholder="MDC" className="input" />
          <input name="mcid" type="number" step="any" defaultValue={s?.mcid ?? ""} placeholder="MCID" className="input" />
        </div>
      </Field>
      <Field label="출처 (논문·가이드라인)" className="lg:col-span-2">
        <input name="source" defaultValue={s?.source ?? ""} className="input" />
      </Field>
      <Field label="메모" className="lg:col-span-2">
        <input name="note" defaultValue={s?.note ?? ""} className="input" />
      </Field>
      <Field label="전문가 검토 상태">
        <select name="validation_status" defaultValue={s?.validation_status ?? "draft"} className="input">
          {Object.entries(APPROVAL_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex items-end">
        <SubmitButton>{s ? "수정 저장" : "기준 추가"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export default async function StandardsPage() {
  const ctx = await requireSystemAdmin();
  const { data } = await ctx.supabase.from("reference_standards").select("*").order("metric_code").order("created_at");
  const rows = (data ?? []) as (ReferenceStandard & { note: string | null })[];

  return (
    <>
      <PageHeader title="평가 기준 DB" description="기준값은 개발자가 정하지 않습니다. 관련 분야 전문가 검토·원문 대조 후 '승인'으로 바꾸세요. 운영 환경은 승인 기준만 사용합니다." />
      <Card title="기준 목록" className="mb-4">
        <div className="space-y-2">
          {rows.map((s) => (
            <details key={s.id} className="rounded-lg border border-slate-200">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <Badge tone={s.validation_status === "approved" ? "green" : s.validation_status === "draft" ? "amber" : "gray"}>
                  {APPROVAL_LABELS[s.validation_status]}
                </Badge>
                <span className="font-medium">{METRICS[s.metric_code as keyof typeof METRICS]?.label ?? s.metric_code}</span>
                <span>{s.label}</span>
                <span className="text-slate-500">
                  {s.cutoff_value != null && `${s.cutoff_value} ${CMP[s.comparison as keyof typeof CMP] ?? ""}`}
                  {s.sex && ` · ${s.sex === "M" ? "남" : "여"}`}
                  {(s.age_min != null || s.age_max != null) && ` · ${s.age_min ?? ""}~${s.age_max ?? ""}세`}
                  {` · ${s.reference_version}`}
                </span>
              </summary>
              <div className="border-t border-slate-100 p-3">
                <StandardForm s={s} />
              </div>
            </details>
          ))}
        </div>
      </Card>
      <Card title="기준 추가">
        <StandardForm />
      </Card>
    </>
  );
}
