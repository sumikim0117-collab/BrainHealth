import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { requireSystemAdmin } from "@/lib/auth/context";
import { loadRules } from "@/lib/data/plans";
import { METRICS } from "@/lib/engines/metrics";
import { SUBCATEGORY_LABELS, type RecommendationRule } from "@/lib/engines/recommend";
import { APPROVAL_LABELS, SLOT_LABELS } from "@/lib/labels";
import { saveRuleAction } from "../actions";

function RuleForm({ r }: { r?: RecommendationRule & { note?: string | null } }) {
  return (
    <ActionForm action={saveRuleAction.bind(null, r?.id ?? null)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="규칙 종류">
        <select name="rule_kind" defaultValue={r?.rule_kind ?? "type_template"} className="input">
          <option value="type_template">기능 유형별 프로그램 구성</option>
          <option value="finding_addon">관리 필요 지표별 추가</option>
        </select>
      </Field>
      <Field label="조건" hint="구성: A·B·C·D / 추가: 지표 코드">
        <input name="condition_key" defaultValue={r?.condition_key ?? ""} required className="input" />
      </Field>
      <Field label="목표">
        <input name="goal" defaultValue={r?.goal ?? ""} required className="input" />
      </Field>
      <Field label="규칙 버전">
        <input name="rule_version" defaultValue={r?.rule_version ?? ""} required className="input" />
      </Field>
      <Field label="구성 (JSON)" className="sm:col-span-2 lg:col-span-4" hint={`slot: warmup|main|cooldown, subcategory: ${Object.keys(SUBCATEGORY_LABELS).join("|")}, count, max_difficulty(선택)`}>
        <textarea name="slots" rows={3} defaultValue={r ? JSON.stringify(r.slots) : '[{"slot":"main","subcategory":"strength_lower","count":1}]'} className="input font-mono text-xs" />
      </Field>
      <Field label="우선순위 (작을수록 우선)">
        <input name="priority" type="number" defaultValue={r?.priority ?? 100} className="input" />
      </Field>
      <Field label="메모">
        <input name="note" defaultValue={r?.note ?? ""} className="input" />
      </Field>
      <Field label="전문가 승인 상태">
        <select name="approval_status" defaultValue={r?.approval_status ?? "draft"} className="input">
          {Object.entries(APPROVAL_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex items-end">
        <SubmitButton>{r ? "수정 저장" : "규칙 추가"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export default async function RulesPage() {
  const ctx = await requireSystemAdmin();
  const rules = (await loadRules(ctx.supabase)).sort((a, b) => a.rule_kind.localeCompare(b.rule_kind) || a.condition_key.localeCompare(b.condition_key));
  const { data: retired } = await ctx.supabase.from("recommendation_rules").select("id").eq("approval_status", "retired");

  return (
    <>
      <PageHeader
        title="추천 규칙"
        description={`고정된 규칙 기반 추천입니다 (머신러닝·생성형 AI 아님). 전문가 검증 후 승인하세요. 폐기된 규칙 ${retired?.length ?? 0}개는 숨김.`}
      />
      <Card title="규칙 목록" className="mb-4">
        <div className="space-y-2">
          {rules.map((r) => (
            <details key={r.id} className="rounded-lg border border-slate-200">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <Badge tone={r.approval_status === "approved" ? "green" : "amber"}>{APPROVAL_LABELS[r.approval_status]}</Badge>
                <span className="font-medium">
                  {r.rule_kind === "type_template" ? `TYPE ${r.condition_key}` : `${METRICS[r.condition_key as keyof typeof METRICS]?.label ?? r.condition_key} 관리 필요`}
                </span>
                <span>{r.goal}</span>
                <span className="text-xs text-slate-500">
                  {r.slots.map((s) => `${SLOT_LABELS[s.slot]}:${SUBCATEGORY_LABELS[s.subcategory] ?? s.subcategory}×${s.count}`).join(", ")}
                </span>
              </summary>
              <div className="border-t border-slate-100 p-3">
                <RuleForm r={r} />
              </div>
            </details>
          ))}
        </div>
      </Card>
      <Card title="규칙 추가">
        <RuleForm />
      </Card>
    </>
  );
}
