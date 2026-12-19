import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { requireOrgUser } from "@/lib/auth/context";
import { getOrgStaff } from "@/lib/data/members";
import { fmtDate } from "@/lib/labels";
import { createProgramAction } from "./actions";

export default async function ProgramsPage() {
  const ctx = await requireOrgUser();
  const [{ data: programs }, staff] = await Promise.all([
    ctx.supabase.from("programs").select("id, name, start_date, end_date, status, program_members(count)").order("start_date", { ascending: false }),
    getOrgStaff(ctx.supabase, ctx.org.id),
  ]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="프로그램 운영" description="기관 운영 프로그램, 참여 회원, 출석, 운동 수행 기록" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="프로그램 목록" className="lg:col-span-2">
          {(programs ?? []).length === 0 ? (
            <Empty>등록된 프로그램이 없습니다.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>프로그램</th>
                  <th>기간</th>
                  <th className="text-right">참여 회원</th>
                </tr>
              </thead>
              <tbody>
                {(programs ?? []).map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/programs/${p.id}`} className="link font-medium">
                        {p.name}
                      </Link>
                    </td>
                    <td className="tabular-nums">
                      {fmtDate(p.start_date)} ~ {fmtDate(p.end_date)}
                    </td>
                    <td className="text-right tabular-nums">{(p.program_members as unknown as { count: number }[])[0]?.count ?? 0}명</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="프로그램 등록 (PRG-001)">
          <ActionForm action={createProgramAction} className="space-y-3">
            <Field label="프로그램명">
              <input name="name" required className="input" />
            </Field>
            <Field label="설명">
              <input name="description" className="input" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="시작일">
                <input name="start_date" type="date" defaultValue={today} required className="input" />
              </Field>
              <Field label="종료일">
                <input name="end_date" type="date" required className="input" />
              </Field>
            </div>
            <Field label="담당강사">
              <select name="staff_id" defaultValue={ctx.userId} className="input">
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <SubmitButton>등록</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
