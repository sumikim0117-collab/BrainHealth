import "server-only";
import type { AppContext } from "@/lib/auth/context";

/**
 * 조회·출력·내보내기 감사로그 (명세서 11장).
 * 생성·수정·삭제는 DB 트리거가 자동 기록하므로 여기서는 기록하지 않는다.
 */
export async function logAccess(
  supabase: AppContext["supabase"],
  action: "select" | "print" | "export" | "approve",
  table: string,
  recordId: string | null,
  detail?: Record<string, unknown>,
) {
  const { error } = await supabase.rpc("log_access", {
    p_action: action,
    p_table: table,
    p_record: recordId,
    p_detail: detail ?? null,
  });
  if (error) {
    // 감사로그 실패는 조용히 넘기지 않는다: 서버 로그에 남기고 호출부에서 판단할 수 있게 던진다.
    console.error("[audit] log_access failed", error.message);
    throw new Error("접근 기록을 남기지 못해 요청을 처리하지 않았습니다.");
  }
}
