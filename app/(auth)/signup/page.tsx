import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field } from "@/components/ui";
import { ORG_TYPE_LABELS } from "@/lib/labels";
import { signupAction } from "../actions";

export default function SignupPage() {
  return (
    <div className="card">
      <h2 className="mb-1 text-lg font-semibold">기관 가입 신청</h2>
      <p className="mb-4 text-sm text-slate-500">시스템 관리자 승인 후 이용할 수 있습니다.</p>
      <ActionForm action={signupAction} className="space-y-4">
        <Field label="기관명">
          <input name="org_name" required className="input" />
        </Field>
        <Field label="기관 유형">
          <select name="org_type" className="input" defaultValue="senior_welfare">
            {Object.entries(ORG_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="주소">
          <input name="org_address" className="input" />
        </Field>
        <Field label="연락처">
          <input name="org_phone" className="input" />
        </Field>
        <hr className="border-slate-200" />
        <Field label="기관 관리자 이름">
          <input name="user_name" required className="input" />
        </Field>
        <Field label="이메일 (로그인 ID)">
          <input name="email" type="email" required className="input" autoComplete="username" />
        </Field>
        <Field label="비밀번호" hint="10자 이상, 영문자와 숫자 포함">
          <input name="password" type="password" required className="input" autoComplete="new-password" />
        </Field>
        <Field label="비밀번호 확인">
          <input name="password_confirm" type="password" required className="input" autoComplete="new-password" />
        </Field>
        <SubmitButton className="btn-primary w-full">가입 신청</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm text-slate-500">
        <Link href="/login" className="link">
          로그인으로 돌아가기
        </Link>
      </p>
    </div>
  );
}
