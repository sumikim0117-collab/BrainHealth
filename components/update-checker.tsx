"use client";

/**
 * 새 배포 자동 반영.
 * - 열려 있는 화면이 /api/version 을 주기적으로(5분, 탭으로 돌아올 때) 확인해 자기 buildId 와 다르면 새 버전으로 바꾼다.
 * - 작성 중인 입력이 없으면: 백그라운드 탭은 바로, 보고 있는 화면은 10초 안내 후 새로고침.
 * - 작성 중인 입력이 있으면: 새로고침하지 않고 안내만 띄운 뒤, 저장하거나 다른 화면으로 이동할 때 새 버전으로 연다.
 * - 이전 배포의 화면 파일을 더 이상 받을 수 없을 때(배포 직후 오류)도 새 버전으로 다시 연다.
 */
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BUILD_ID, type VersionInfo } from "@/lib/version";

const CHECK_EVERY_MS = 5 * 60_000;
const MIN_GAP_MS = 30_000;
const COUNTDOWN_S = 10;
// 같은 새 버전으로 이미 새로고침했는데도 옛 버전이면(캐시 등) 무한 새로고침하지 않도록 기록
const RELOADED_KEY = "bh-update-reloaded-for";

function reloadTo(target: string) {
  try {
    if (sessionStorage.getItem(RELOADED_KEY) === target) return false;
    sessionStorage.setItem(RELOADED_KEY, target);
  } catch {
    // 저장소를 못 쓰는 환경이면 그냥 새로고침
  }
  window.location.reload();
  return true;
}

function isChunkError(reason: unknown) {
  const text = reason instanceof Error ? `${reason.name} ${reason.message}` : String(reason ?? "");
  return /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(text);
}

export function UpdateChecker() {
  const pathname = usePathname();
  const [next, setNext] = useState<VersionInfo | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const nextRef = useRef<VersionInfo | null>(null);
  const lastCheck = useRef(0);
  const firstPath = useRef(true);

  const markDirty = (v: boolean) => {
    dirtyRef.current = v;
    setDirty(v);
  };

  /** 새 버전 반영 시도. 작성 중이면 미룬다. */
  const apply = useCallback((info: VersionInfo) => {
    if (dirtyRef.current) return;
    if (document.hidden) {
      if (!reloadTo(info.buildId)) setCountdown(null);
      return;
    }
    setCountdown((c) => c ?? COUNTDOWN_S);
  }, []);

  const check = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheck.current < MIN_GAP_MS) return nextRef.current;
      lastCheck.current = now;
      try {
        const res = await fetch("/api/version", { cache: "no-store", headers: { accept: "application/json" } });
        if (!res.ok) return null;
        const info = (await res.json()) as VersionInfo;
        if (!info?.buildId || info.buildId === BUILD_ID) return null;
        nextRef.current = info;
        setNext(info);
        apply(info);
        return info;
      } catch {
        return null; // 오프라인·일시 오류: 다음 확인 때 다시
      }
    },
    [apply],
  );

  // 주기 확인 + 탭으로 돌아오거나 창이 다시 활성화될 때 확인
  useEffect(() => {
    const t = window.setInterval(() => void check(true), CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.hidden) return;
      if (nextRef.current) apply(nextRef.current);
      void check();
    };
    const onOnline = () => void check(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onOnline);
    void check(true);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [check, apply]);

  // 폼에 무언가 입력하면 "작성 중" (새로고침하면 사라지므로 자동 새로고침을 미룬다)
  useEffect(() => {
    const onInput = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest?.("form") || (el as HTMLInputElement).type === "file") return;
      if (!dirtyRef.current) {
        markDirty(true);
        setCountdown(null);
      }
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
    };
  }, []);

  // 화면 이동(저장 후 이동 포함): 작성 중 표시를 풀고, 새 버전이 있으면 이동한 화면을 새 버전으로 다시 연다
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    markDirty(false);
    if (nextRef.current) reloadTo(nextRef.current.buildId);
  }, [pathname]);

  // 안내 후 자동 새로고침
  useEffect(() => {
    if (countdown === null || !next) return;
    if (countdown <= 0) {
      if (!reloadTo(next.buildId)) setCountdown(null);
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, next]);

  // 배포 직후 옛 화면 파일을 받지 못하는 오류 → 새 버전이 확인되면 다시 연다
  useEffect(() => {
    const recover = async (reason: unknown) => {
      if (!isChunkError(reason)) return;
      const info = nextRef.current ?? (await check(true));
      if (info) reloadTo(info.buildId);
    };
    const onRejection = (e: PromiseRejectionEvent) => void recover(e.reason);
    const onError = (e: ErrorEvent | Event) => {
      const target = e.target as HTMLScriptElement | HTMLLinkElement | null;
      const src = target && "src" in target ? target.src : target && "href" in target ? target.href : "";
      if (src && src.includes("/_next/")) void recover(new Error("ChunkLoadError " + src));
      else if (e instanceof ErrorEvent) void recover(e.error ?? e.message);
    };
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError, true);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError, true);
    };
  }, [check]);

  if (!next) return null;

  const reloadNow = () => {
    if (dirtyRef.current && !window.confirm("저장하지 않은 입력 내용이 사라집니다. 지금 새로고침할까요?")) return;
    try {
      sessionStorage.removeItem(RELOADED_KEY);
    } catch {}
    window.location.reload();
  };

  return (
    <div role="status" aria-live="polite" className="no-print fixed right-4 bottom-4 z-50 w-[min(92vw,380px)] rounded-xl bg-brand-700 p-4 text-sm text-white shadow-lg">
      <p className="font-semibold">새 버전(v{next.version})이 배포되었습니다</p>
      <p className="mt-1 text-white/80">
        {dirty
          ? "작성 중인 내용이 있어 자동 새로고침을 미뤘습니다. 저장하거나 다른 화면으로 이동하면 새 버전으로 열립니다."
          : countdown !== null
            ? `${countdown}초 후 자동으로 새로고침합니다.`
            : "다른 화면으로 이동하면 새 버전으로 열립니다."}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={reloadNow} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-brand-700 hover:bg-brand-100">
          지금 새로고침
        </button>
        {countdown !== null && !dirty && (
          <button type="button" onClick={() => setCountdown(null)} className="rounded-lg px-3 py-1.5 text-white/90 hover:bg-white/10">
            나중에
          </button>
        )}
      </div>
    </div>
  );
}
