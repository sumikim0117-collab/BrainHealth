import "server-only";
import { createClient } from "@supabase/supabase-js";
import { isLocalMode } from "@/lib/env";
import { createLocalAdminClient } from "@/lib/local/client";

/**
 * service_role 클라이언트: RLS를 무시한다.
 * 허용된 사용처 (scripts/check-no-llm.mjs 가 import 위치를 검사한다):
 *   - app/(app)/admin/users/actions.ts : 시스템 관리자의 비밀번호 초기화
 *   - lib/data/accounts.ts             : 시스템 관리자 화면의 로그인 방식(이메일·카카오) 조회
 * 그 밖의 코드에서는 절대 사용하지 않는다.
 * LOCAL_MODE=true 이면 로컬 저장소용 관리자 클라이언트를 돌려준다 (DB 연동 전 임시).
 */
export function createAdminClient() {
  if (isLocalMode()) return createLocalAdminClient() as unknown as ReturnType<typeof createClient>;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았습니다.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
