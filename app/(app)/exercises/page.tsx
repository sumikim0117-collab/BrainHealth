import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { loadLibrary } from "@/lib/data/plans";
import { RESTRICTION_TAG_LABELS, SUBCATEGORY_LABELS } from "@/lib/engines/recommend";
import { APPROVAL_LABELS, CATEGORY_LABELS, POSITION_LABELS } from "@/lib/labels";

/** EXR-008: 등록 운동 콘텐츠 조회 (편집은 시스템 관리자) */
export default async function ExercisesPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const ctx = await requireOrgUser();
  const { category = "" } = await searchParams;
  const library = (await loadLibrary(ctx.supabase)).filter((e) => !category || e.category === category);

  return (
    <>
      <PageHeader title="운동 콘텐츠" description={`${library.length}개 · 콘텐츠 등록·수정은 시스템 관리자가 합니다.`} />
      <form className="mb-4 flex gap-2">
        <select name="category" defaultValue={category} className="input !w-48">
          <option value="">전체 대분류</option>
          {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn-secondary">조회</button>
      </form>
      {library.length === 0 ? (
        <Card>
          <Empty>등록된 운동이 없습니다.</Empty>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {library.map((e) => (
            <Card key={e.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">
                    {e.exercise_code} · {CATEGORY_LABELS[e.category]} · {SUBCATEGORY_LABELS[e.subcategory] ?? e.subcategory}
                  </p>
                  <h3 className="font-semibold">{e.name}</h3>
                </div>
                <Badge tone={e.approval_status === "approved" ? "green" : "amber"}>{APPROVAL_LABELS[e.approval_status]}</Badge>
              </div>
              <p className="mt-2 text-sm text-slate-700">{e.description}</p>
              <dl className="mt-2 grid grid-cols-[5rem_1fr] gap-y-0.5 text-xs text-slate-600">
                <dt>자세·난이도</dt>
                <dd>
                  {POSITION_LABELS[e.position]} · {e.difficulty_level}단계
                </dd>
                <dt>운동량</dt>
                <dd>
                  {[e.sets && `${e.sets}세트`, e.repetition && `${e.repetition}회`, e.duration_min && `${e.duration_min}분`].filter(Boolean).join(" · ") || "—"}
                </dd>
                {e.cognitive_task && (
                  <>
                    <dt>인지과제</dt>
                    <dd>{e.cognitive_task}</dd>
                  </>
                )}
                {e.equipment && (
                  <>
                    <dt>도구</dt>
                    <dd>{e.equipment}</dd>
                  </>
                )}
                {e.safety_condition && (
                  <>
                    <dt>주의</dt>
                    <dd className="text-amber-800">{e.safety_condition}</dd>
                  </>
                )}
                {e.contraindication_tags.length > 0 && (
                  <>
                    <dt>제외 대상</dt>
                    <dd>{e.contraindication_tags.map((t) => RESTRICTION_TAG_LABELS[t] ?? t).join(", ")}</dd>
                  </>
                )}
                <dt>난이도 조절</dt>
                <dd>
                  ↑ {e.progression ?? "—"} / ↓ {e.regression ?? "—"}
                </dd>
              </dl>
              {e.media_url && /^https:\/\//.test(e.media_url) && (
                <a href={e.media_url} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-block text-sm">
                  사진·영상 보기
                </a>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
