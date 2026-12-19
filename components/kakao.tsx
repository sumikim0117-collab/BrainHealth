import { ActionForm, SubmitButton } from "@/components/forms";
import { kakaoLoginAction } from "@/app/(auth)/actions";

/** 카카오로 시작하기 (카카오 디자인 가이드: 노란 배경 #FEE500, 검정 글자) */
export function KakaoButton({ label = "카카오로 시작하기" }: { label?: string }) {
  return (
    <ActionForm action={kakaoLoginAction}>
      <SubmitButton
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#FEE500] px-4 py-2.5 text-sm font-semibold text-black/85 hover:brightness-95 disabled:opacity-60"
        pendingText="카카오로 이동 중…"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <path
            fill="currentColor"
            d="M12 3C6.48 3 2 6.48 2 10.78c0 2.77 1.86 5.2 4.66 6.58l-.95 3.48c-.08.3.26.55.52.38l4.15-2.74c.53.06 1.07.09 1.62.09 5.52 0 10-3.48 10-7.79S17.52 3 12 3z"
          />
        </svg>
        {label}
      </SubmitButton>
    </ActionForm>
  );
}
