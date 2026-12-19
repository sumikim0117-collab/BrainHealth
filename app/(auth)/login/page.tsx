import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { KakaoButton } from "@/components/kakao";
import { Field } from "@/components/ui";
import { loginAction } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="card">
      <h2 className="mb-4 text-lg font-semibold">로그인</h2>
      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ActionForm action={loginAction} className="space-y-4">
        <Field label="이메일">
          <input name="email" type="email" autoComplete="username" required className="input" />
        </Field>
        <Field label="비밀번호">
          <input name="password" type="password" autoComplete="current-password" required className="input" />
        </Field>
        <SubmitButton className="btn-primary w-full">로그인</SubmitButton>
      </ActionForm>
      <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        또는
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <KakaoButton label="카카오로 로그인" />
      <p className="mt-3 text-center text-xs text-slate-500">비밀번호를 잊었다면 시스템 관리자에게 초기화를 요청하세요.</p>
      <div className="mt-4 space-y-1 border-t border-slate-100 pt-4 text-center text-sm text-slate-500">
        <p>
          기관에 파견되는 강사인가요?{" "}
          <Link href="/signup/instructor" className="link">
            강사 회원가입
          </Link>
        </p>
        <p>
          처음 이용하는 기관인가요?{" "}
          <Link href="/signup" className="link">
            기관 가입 신청
          </Link>
        </p>
      </div>
    </div>
  );
}
