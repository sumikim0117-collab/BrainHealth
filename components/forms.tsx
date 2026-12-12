"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

export type ActionState = { error?: string; ok?: string } | undefined;
export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/** ActionForm 이 직접 제출을 처리하므로 useFormStatus 대신 이 값으로 처리 중 상태를 알린다 */
const PendingContext = createContext(false);

export function SubmitButton({
  children,
  className = "btn-primary",
  pendingText = "처리 중…",
  confirm,
  name,
  value,
}: {
  children: React.ReactNode;
  className?: string;
  pendingText?: string;
  confirm?: string;
  name?: string;
  value?: string;
}) {
  const formStatus = useFormStatus();
  const pending = useContext(PendingContext) || formStatus.pending;
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      name={name}
      value={value}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? pendingText : children}
    </button>
  );
}

/**
 * 서버 액션 결과(오류·완료 메시지)를 폼 위에 표시하는 래퍼.
 * React 19는 action 으로 제출한 폼을 끝난 뒤 자동으로 비운다. 그러면 검증 오류가 났을 때 입력값이 모두 사라지므로,
 * 자바스크립트가 동작할 때는 제출을 직접 처리해 입력값을 유지한다 (성공 시 비우기는 resetOnSuccess).
 * action 속성은 자바스크립트가 로드되기 전 제출(점진적 향상)을 위해 그대로 둔다.
 */
export function ActionForm({
  action,
  children,
  className = "",
  resetOnSuccess = false,
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (isPending) return;
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const fd = new FormData(e.currentTarget, submitter);
        startTransition(() => formAction(fd));
      }}
    >
      {state?.error && <div className="alert-error mb-4">{state.error}</div>}
      {state?.ok && <div className="alert-ok mb-4">{state.ok}</div>}
      <PendingContext.Provider value={isPending}>{children}</PendingContext.Provider>
    </form>
  );
}
