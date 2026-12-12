import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field } from "@/components/ui";
import { loginAction } from "../actions";

export default function LoginPage() {
  return (
    <div className="card">
      <h2 className="mb-4 text-lg font-semibold">로그인</h2>
      <ActionForm action={loginAction} className="space-y-4">
        <Field label="이메일">
          <input name="email" type="email" autoComplete="username" required className="input" />
        </Field>
        <Field label="비밀번호">
          <input name="password" type="password" autoComplete="current-password" required className="input" />
        </Field>
        <SubmitButton className="btn-primary w-full">로그인</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm text-slate-500">
        처음 이용하는 기관인가요?{" "}
        <Link href="/signup" className="link">
          기관 가입 신청
        </Link>
      </p>
    </div>
  );
}
