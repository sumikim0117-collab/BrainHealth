import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { requireSystemAdmin } from "@/lib/auth/context";
import type { ExerciseRow } from "@/lib/data/plans";
import { METRICS } from "@/lib/engines/metrics";
import { RESTRICTION_TAG_LABELS, SUBCATEGORY_LABELS } from "@/lib/engines/recommend";
import { APPROVAL_LABELS, CATEGORY_LABELS, POSITION_LABELS } from "@/lib/labels";
import { saveExerciseAction } from "../actions";

function ExerciseForm({ e }: { e?: ExerciseRow }) {
  const text = (name: keyof ExerciseRow, label: string, span = false) => (
    <Field label={label} className={span ? "lg:col-span-2" : ""}>
      <input name={name} defaultValue={(e?.[name] as string | null) ?? ""} className="input" />
    </Field>
  );
  const num = (name: keyof ExerciseRow, label: string) => (
    <Field label={label}>
      <input name={name} type="number" defaultValue={(e?.[name] as number | null) ?? ""} className="input" />
    </Field>
  );
  return (
    <ActionForm action={saveExerciseAction.bind(null, e?.id ?? null)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {text("exercise_code", "운동 코드")}
      {text("name", "운동명")}
      <Field label="대분류">
        <select name="category" defaultValue={e?.category ?? "MUSCLE"} className="input">
          {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <Field label="중분류">
        <select name="subcategory" defaultValue={e?.subcategory ?? "strength_lower"} className="input">
          {Object.entries(SUBCATEGORY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      {text("target_function", "목표 기능")}
      <Field label="난이도">
        <select name="difficulty_level" defaultValue={String(e?.difficulty_level ?? 1)} className="input">
          <option value="1">1단계</option>
          <option value="2">2단계</option>
          <option value="3">3단계</option>
        </select>
      </Field>
      <Field label="자세">
        <select name="position" defaultValue={e?.position ?? "seated"} className="input">
          {Object.entries(POSITION_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      {text("movement_type", "동작 유형")}
      {text("cognitive_task", "결합 인지과제")}
      {text("equipment", "필요 도구")}
      {num("duration_min", "운동시간(분)")}
      {num("repetition", "반복 횟수")}
      {num("sets", "세트 수")}
      {text("intensity", "운동 강도")}
      {num("rest_time_sec", "휴식시간(초)")}
      {text("safety_condition", "제한 및 주의사항", true)}
      {text("progression", "난이도 증가 조건")}
      {text("regression", "난이도 감소 조건")}
      {text("description", "동작 설명", true)}
      {text("media_url", "사진·영상 경로 (https)")}
      {text("evidence_source", "근거 출처")}
      <div className="sm:col-span-2">
        <p className="label">연계 평가 지표</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {Object.values(METRICS).map((m) => (
            <label key={m.code} className="flex items-center gap-1 text-xs">
              <input type="checkbox" name="assessment_mapping" value={m.code} defaultChecked={e?.assessment_mapping.includes(m.code)} />
              {m.label}
            </label>
          ))}
        </div>
      </div>
      <div className="sm:col-span-2">
        <p className="label">제외 대상 (회원 제한사항과 겹치면 추천에서 제외)</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {Object.entries(RESTRICTION_TAG_LABELS).map(([v, l]) => (
            <label key={v} className="flex items-center gap-1 text-xs">
              <input type="checkbox" name="contraindication_tags" value={v} defaultChecked={e?.contraindication_tags.includes(v)} />
              {l}
            </label>
          ))}
        </div>
      </div>
      <Field label="전문가 승인 상태">
        <select name="approval_status" defaultValue={e?.approval_status ?? "draft"} className="input">
          {Object.entries(APPROVAL_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex items-end">
        <SubmitButton>{e ? "수정 저장" : "운동 추가"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export default async function AdminExercisesPage() {
  const ctx = await requireSystemAdmin();
  const { data } = await ctx.supabase.from("exercise_library").select("*").order("exercise_code");
  const library = (data ?? []) as ExerciseRow[];
  const counts = new Map<string, number>();
  for (const e of library) if (e.approval_status !== "retired") counts.set(e.subcategory, (counts.get(e.subcategory) ?? 0) + 1);

  return (
    <>
      <PageHeader title="운동 콘텐츠 DB" description={`${library.length}개 등록 · 명세서 목표 90개 (기획 목표이며 검증된 적정 수가 아님)`} />
      <Card title="중분류별 현황" className="mb-4">
        <div className="flex flex-wrap gap-2 text-sm">
          {Object.entries(SUBCATEGORY_LABELS).map(([v, l]) => (
            <Badge key={v} tone="gray">
              {l} {counts.get(v) ?? 0}
            </Badge>
          ))}
        </div>
      </Card>
      <Card title="콘텐츠 목록" className="mb-4">
        <div className="space-y-2">
          {library.map((e) => (
            <details key={e.id} className="rounded-lg border border-slate-200">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <Badge tone={e.approval_status === "approved" ? "green" : e.approval_status === "draft" ? "amber" : "gray"}>{APPROVAL_LABELS[e.approval_status]}</Badge>
                <span className="text-slate-500">{e.exercise_code}</span>
                <span className="font-medium">{e.name}</span>
                <span className="text-slate-500">
                  {SUBCATEGORY_LABELS[e.subcategory]} · {POSITION_LABELS[e.position]} · {e.difficulty_level}단계
                </span>
              </summary>
              <div className="border-t border-slate-100 p-3">
                <ExerciseForm e={e} />
              </div>
            </details>
          ))}
        </div>
      </Card>
      <Card title="운동 추가">
        <ExerciseForm />
      </Card>
    </>
  );
}
