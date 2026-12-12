import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isLocalMode } from "@/lib/env";

/**
 * 사용자 세션으로 접속하는 Supabase 클라이언트. 모든 쿼리에 RLS가 적용된다.
 * 건강정보는 이 클라이언트를 통해 서버에서만 조회한다 (개발계획서 5.5).
 * LOCAL_MODE=true 이면 로컬 파일 저장소(lib/local)를 쓰는 대체 클라이언트를 돌려준다 (DB 연동 전 임시).
 */
export async function createClient() {
  const cookieStore = await cookies();
  if (isLocalMode()) {
    const { createLocalClient } = await import("@/lib/local/client");
    return (await createLocalClient(cookieStore)) as unknown as ReturnType<typeof supabaseClient>;
  }
  return supabaseClient(cookieStore);
}

function supabaseClient(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // 서버 컴포넌트에서는 쿠키를 쓸 수 없다. 세션 갱신은 middleware가 처리한다.
          }
        },
      },
    },
  );
}
