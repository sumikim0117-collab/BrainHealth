import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * 카카오 로그인 콜백. Supabase가 돌려준 code 를 세션으로 바꾼 뒤 앱으로 보낸다.
 * 처음 들어온 카카오 계정은 DB 가입 트리거가 소속 없는 강사 계정을 만든다 (/pending 에서 배정 대기).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const failed = (msg: string) => NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(msg)}`);

  if (!code) return failed(searchParams.get("error_description") ?? "카카오 로그인이 취소되었습니다.");
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return failed(`카카오 로그인에 실패했습니다: ${error.message}`);
  return NextResponse.redirect(`${origin}/`);
}
