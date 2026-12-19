import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isLocalMode } from "@/lib/env";

// /api/version: 열려 있는 화면(로그인 화면 포함)이 새 배포를 확인하는 곳. 버전 정보만 있다.
// /sw.js, /manifest.webmanifest: 설치형 앱(PWA) 파일. 로그인 전에도 받아야 한다.
// /auth/callback: 카카오 로그인 후 돌아오는 곳 (세션을 여기서 만든다)
const PUBLIC_PATHS = ["/login", "/signup", "/auth/callback", "/api/version", "/sw.js", "/manifest.webmanifest"];

export async function middleware(request: NextRequest) {
  // 로컬 모드 (DB 연동 전 임시): 세션 쿠키가 없으면 로그인으로. 쿠키 검증은 서버(getContext)에서 한다.
  if (isLocalMode()) {
    if (PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p))) return NextResponse.next();
    if (request.cookies.get("bh_local_session")?.value) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // Supabase 미설정: 설정 안내가 표시되는 로그인 화면으로 보낸다 (기관 화면은 DB 없이 열 수 없음)
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    if (PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p))) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // 세션 갱신 (getUser는 토큰을 서버에서 검증한다)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|ocr/|.*\\.(?:png|jpg|svg|ttf)$).*)"],
};
