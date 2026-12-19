import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { KakaoButton } from "@/components/kakao";
import { Field } from "@/components/ui";
import { instructorSignupAction } from "../../actions";

/** 강사 회원가입: 카카오 또는 이메일. 가입 후 시스템 관리자가 소속 기관을 배정한다. */
export default function InstructorSignupPage() {
  return (
    <div className="card">
      <h2 className="mb-1 text-lg font-semibold">강사 회원가입</h2>
      <p className="mb-4 text-sm text-slate-500">가입 후 시스템 관리자가 파견 기관을 배정하면 이용할 수 있습니다.</p>

      <KakaoButton label="카카오로 가입하기" />

      <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        또는 이메일로 가입
        <span className="h-px flex-1 bg-slate-200" />
      </div>

      <ActionForm action={instructorSignupAction} className="space-y-4">
        <Field label="이름">
          <input name="user_name" required className="input" autoComplete="name" />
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
        <SubmitButton className="btn-primary w-full">이메일로 가입</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm text-slate-500">
        <Link href="/login" className="link">
          로그인으로 돌아가기
        </Link>
      </p>
    </div>
  );
}
