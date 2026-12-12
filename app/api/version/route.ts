import { NextResponse } from "next/server";
import { versionInfo } from "@/lib/version";

// 지금 서비스 중인 배포의 버전. 열려 있는 화면이 새 배포를 알아채는 데 쓴다 (로그인 없이 열람, 개인정보 없음).
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(versionInfo(), {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
