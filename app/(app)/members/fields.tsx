import { Field } from "@/components/ui";
import { ACTIVITY_LABELS, ASSISTIVE_LABELS, MEMBER_STATUS_LABELS } from "@/lib/labels";
import { RESTRICTION_TAG_LABELS } from "@/lib/engines/recommend";
import type { HealthProfileRow, MemberRow } from "@/lib/data/members";

export function MemberFields({
  m,
  staff,
  showStatus,
}: {
  m?: Partial<MemberRow>;
  staff: { id: string; name: string }[];
  showStatus?: boolean;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const scc = m?.subjective_cognitive_complaint;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="회원번호">
        <input name="member_no" required defaultValue={m?.member_no} className="input" placeholder="BH-0001" />
      </Field>
      <Field label="이름">
        <input name="name" required defaultValue={m?.name} className="input" />
      </Field>
      <Field label="생년월일">
        <input name="birth_date" type="date" required defaultValue={m?.birth_date} className="input" />
      </Field>
      <Field label="성별">
        <select name="sex" required defaultValue={m?.sex ?? ""} className="input">
          <option value="" disabled>
            선택
          </option>
          <option value="F">여성</option>
          <option value="M">남성</option>
        </select>
      </Field>
      <Field label="신장 (cm)">
        <input name="height_cm" type="number" step="0.1" min={100} max={220} defaultValue={m?.height_cm ?? ""} className="input" />
      </Field>
      <Field label="체중 (kg)">
        <input name="weight_kg" type="number" step="0.1" min={25} max={200} defaultValue={m?.weight_kg ?? ""} className="input" />
      </Field>
      <Field label="교육연수 (년)" hint="인지검사 규준 적용에 사용">
        <input name="education_years" type="number" min={0} max={30} defaultValue={m?.education_years ?? ""} className="input" />
      </Field>
      <Field label="주관적 인지 불편감">
        <select
          name="subjective_cognitive_complaint"
          defaultValue={scc === true ? "yes" : scc === false ? "no" : ""}
          className="input"
        >
          <option value="">미확인</option>
          <option value="yes">있음</option>
          <option value="no">없음</option>
        </select>
      </Field>
      <Field label="등록일">
        <input name="registered_at" type="date" required defaultValue={m?.registered_at ?? today} className="input" />
      </Field>
      <Field label="프로그램 (메모)">
        <input name="program_label" defaultValue={m?.program_label ?? ""} className="input" />
      </Field>
      <Field label="담당강사">
        <select name="staff_id" defaultValue={m?.staff_id ?? ""} className="input">
          <option value="">지정 안 함</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      {showStatus && (
        <Field label="회원 상태">
          <select name="status" defaultValue={m?.status ?? "active"} className="input">
            {Object.entries(MEMBER_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      )}
    </div>
  );
}

export function HealthFields({ h }: { h?: Partial<HealthProfileRow> | null }) {
  const fall = h?.fall_history;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="기저질환">
          <textarea name="conditions" rows={2} defaultValue={h?.conditions ?? ""} className="input" />
        </Field>
        <Field label="복용약물">
          <textarea name="medications" rows={2} defaultValue={h?.medications ?? ""} className="input" />
        </Field>
        <Field label="통증 (부위·정도)">
          <input name="pain" defaultValue={h?.pain ?? ""} className="input" />
        </Field>
        <Field label="수술 이력">
          <input name="surgery_history" defaultValue={h?.surgery_history ?? ""} className="input" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="낙상 경험">
          <select name="fall_history" defaultValue={fall === true ? "yes" : fall === false ? "no" : ""} className="input">
            <option value="">미확인</option>
            <option value="yes">있음</option>
            <option value="no">없음</option>
          </select>
        </Field>
        <Field label="최근 12개월 낙상 횟수">
          <input name="fall_count_12m" type="number" min={0} max={50} defaultValue={h?.fall_count_12m ?? ""} className="input" />
        </Field>
        <Field label="보조기 사용">
          <select name="assistive_device" defaultValue={h?.assistive_device ?? "none"} className="input">
            {Object.entries(ASSISTIVE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="신체활동 수준">
          <select name="activity_level" defaultValue={h?.activity_level ?? ""} className="input">
            <option value="">미확인</option>
            {Object.entries(ACTIVITY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="운동 경험" className="sm:col-span-2">
          <input name="exercise_experience" defaultValue={h?.exercise_experience ?? ""} className="input" />
        </Field>
      </div>
      <div>
        <p className="label">운동 제한사항 (추천 시 해당 동작 제외)</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {Object.entries(RESTRICTION_TAG_LABELS).map(([v, l]) => (
            <label key={v} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="restriction_tags" value={v} defaultChecked={h?.restriction_tags?.includes(v)} className="h-4 w-4" />
              {l}
            </label>
          ))}
        </div>
      </div>
      <Field label="기타 운동 제한사항">
        <input name="exercise_restrictions" defaultValue={h?.exercise_restrictions ?? ""} className="input" />
      </Field>
      <label className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm">
        <input type="checkbox" name="requires_medical_review" defaultChecked={h?.requires_medical_review} className="mt-0.5 h-4 w-4" />
        <span>
          <strong>의료진 확인 필요</strong> — 운동 참여 전 의료진 확인이 필요한 상태입니다. 선택하면 운동 추천이 보류됩니다.
        </span>
      </label>
    </div>
  );
}
