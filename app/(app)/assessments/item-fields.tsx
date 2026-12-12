import { ITEM_DEFS } from "@/lib/assessment-form";
import { RESULT_STATUS_LABELS } from "@/lib/labels";
import type { StoredResult } from "@/lib/engines/scoring";
import { MocaOcr } from "./moca-ocr";

/** 평가 항목 입력 영역 (신규·수정 공용) */
export function AssessmentItemFields({ existing }: { existing?: StoredResult[] }) {
  const byCode = new Map((existing ?? []).map((r) => [r.type_code, r]));
  const isNew = !existing;
  return (
    <div className="space-y-3">
      {ITEM_DEFS.map((def) => {
        const prev = byCode.get(def.code);
        const include = prev ? true : isNew ? def.code !== "CIST" : false;
        return (
          <details key={def.code} open={include} className="rounded-xl border border-slate-200 bg-white">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" name={`${def.code}__include`} defaultChecked={include} className="h-5 w-5" />
                {def.name}
              </label>
              <span className="text-xs text-slate-500">{def.category}</span>
              <select
                name={`${def.code}__status`}
                defaultValue={prev?.status ?? "completed"}
                className="input ml-auto !w-auto !min-h-9 !py-1"
                aria-label={`${def.name} 측정 상태`}
              >
                {Object.entries(RESULT_STATUS_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </summary>
            <div className="border-t border-slate-100 px-4 py-4">
              {def.note && <p className="mb-3 text-xs text-slate-500">{def.note}</p>}
              {def.code === "MOCA" && <MocaOcr />}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {def.fields.map((f) => {
                  const name = `${def.code}__${f.key}`;
                  const src = f.target === "raw" ? (f.key === "value" ? { value: prev?.value } : prev?.details) : prev?.protocol;
                  const pv = src?.[f.key as keyof typeof src];
                  const dv = pv === undefined || pv === null ? f.defaultValue ?? "" : String(pv);
                  if (f.kind === "checkbox") {
                    const checked = prev ? pv === true : f.defaultValue === "on";
                    return (
                      <label key={f.key} className="flex items-center gap-2 self-end pb-2 text-sm">
                        <input type="checkbox" name={name} defaultChecked={checked} className="h-4 w-4" />
                        {f.label}
                      </label>
                    );
                  }
                  return (
                    <div key={f.key}>
                      <label className="label" htmlFor={name}>
                        {f.label}
                        {f.unit && <span className="ml-1 font-normal text-slate-400">({f.unit})</span>}
                        {f.required && <span className="ml-0.5 text-rose-500">*</span>}
                      </label>
                      {f.kind === "select" ? (
                        <select id={name} name={name} defaultValue={dv} className="input">
                          {f.options!.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={name}
                          name={name}
                          type={f.kind === "number" ? "number" : "text"}
                          inputMode={f.kind === "number" ? "decimal" : undefined}
                          step={f.step}
                          min={f.min}
                          max={f.max}
                          defaultValue={dv}
                          className="input"
                        />
                      )}
                      {f.hint && <p className="hint">{f.hint}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          </details>
        );
      })}
      <p className="text-xs text-slate-500">
        * 표시는 상태가 &lsquo;완료&rsquo;일 때 필수입니다. 측정하지 못한 항목은 0을 입력하지 말고 상태를 &lsquo;미실시&rsquo; 또는
        &lsquo;중단&rsquo;으로 선택하세요 (결측값으로 저장).
      </p>
    </div>
  );
}
