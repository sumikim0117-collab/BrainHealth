"use client";

/**
 * 설치형 앱(PWA): 서비스 워커 등록과 "앱 설치" 버튼.
 * - 안드로이드·PC(Chrome·Edge·삼성 인터넷): 브라우저 설치 창을 띄운다.
 * - 아이폰·아이패드(Safari): 설치 창이 없으므로 "공유 → 홈 화면에 추가" 방법을 안내한다.
 * - 이미 설치된 앱으로 열었으면 버튼을 숨긴다.
 */
import { useEffect, useState } from "react";
import { Icon } from "./icons";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

declare global {
  interface Window {
    __bhInstallPrompt?: InstallPromptEvent | null;
  }
}

const PROMPT_EVENT = "bh-install-prompt";

export function PwaRegister() {
  useEffect(() => {
    // 설치 창 이벤트는 화면이 뜨자마자 올 수 있어 여기서 먼저 받아 둔다
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__bhInstallPrompt = e as InstallPromptEvent;
      window.dispatchEvent(new Event(PROMPT_EVENT));
    };
    const onInstalled = () => {
      window.__bhInstallPrompt = null;
      window.dispatchEvent(new Event(PROMPT_EVENT));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // 서비스 워커는 보안 연결(https, localhost)에서만 동작한다
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** variant: side = 사이드바 메뉴 모양, compact = 작은 화면 상단 버튼, card = 로그인 화면. 안내 창은 placement 방향으로 연다. */
export function InstallAppButton({
  className = "",
  variant = "side",
  placement = "up",
}: {
  className?: string;
  variant?: "side" | "compact" | "card";
  placement?: "up" | "down";
}) {
  const [mode, setMode] = useState<"hidden" | "prompt" | "ios">("hidden");
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const update = () => {
      if (isStandalone()) setMode("hidden");
      else if (window.__bhInstallPrompt) setMode("prompt");
      else if (isIos()) setMode("ios");
      else setMode("hidden");
    };
    update();
    window.addEventListener(PROMPT_EVENT, update);
    return () => window.removeEventListener(PROMPT_EVENT, update);
  }, []);

  if (mode === "hidden") return null;

  const onClick = async () => {
    if (mode === "ios") {
      setHelp((v) => !v);
      return;
    }
    const e = window.__bhInstallPrompt;
    if (!e) return;
    await e.prompt();
    const { outcome } = await e.userChoice;
    // 설치 창은 한 번만 쓸 수 있다. 취소했으면 브라우저가 나중에 다시 보내 주고, 그때 버튼이 다시 나타난다.
    window.__bhInstallPrompt = null;
    if (outcome) setMode("hidden");
  };

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={onClick}
        className={
          variant === "side"
            ? "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            : variant === "compact"
              ? "btn-secondary btn-sm"
              : "btn-secondary w-full justify-center"
        }
      >
        <Icon name="download" className={variant === "side" ? "h-5 w-5" : "h-4 w-4"} />
        {variant === "compact" ? "앱 설치" : "앱으로 설치 (홈 화면에 추가)"}
      </button>
      {help && (
        <div
          role="dialog"
          className={`absolute z-40 w-72 rounded-xl bg-white p-4 text-sm text-slate-700 shadow-lg ring-1 ring-slate-200 ${placement === "up" ? "bottom-full mb-2" : "top-full mt-2"} ${variant === "compact" ? "right-0" : "left-0"}`}
        >
          <p className="font-semibold text-slate-900">아이폰·아이패드에 설치하기</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Safari 아래(또는 위)의 공유 버튼 <Icon name="upload" className="inline h-4 w-4 align-text-bottom" />을 누릅니다.</li>
            <li>
              <b>홈 화면에 추가</b>를 고릅니다.
            </li>
            <li>오른쪽 위 <b>추가</b>를 누르면 홈 화면에 BrainHealth 앱이 생깁니다.</li>
          </ol>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setHelp(false)}>
            닫기
          </button>
        </div>
      )}
    </div>
  );
}
