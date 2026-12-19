import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 계정별 로그인 방식 (email, kakao). Auth 사용자 정보는 service_role 키로만 읽을 수 있다.
 * 시스템 관리자 화면(/admin/users)에서만 호출한다.
 */
export async function getLoginMethods(): Promise<Map<string, string[]>> {
  const admin = createAdminClient();
  const methods = new Map<string, string[]>();
  const perPage = 1000;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) break;
    for (const u of data.users) {
      const providers = new Set<string>([...(u.identities ?? []).map((i) => i.provider), ...((u.app_metadata?.providers as string[] | undefined) ?? [])]);
      methods.set(u.id, [...providers]);
    }
    if (data.users.length < perPage) break;
  }
  return methods;
}
