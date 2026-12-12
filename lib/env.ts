/** 전문가 미승인(draft) 기준·규칙·콘텐츠 사용 허용 여부. 운영에서는 false. */
export function allowDraft(): boolean {
  return process.env.ALLOW_DRAFT_STANDARDS === "true";
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * 로컬 모드: Supabase 없이 .local-data/db.json 으로 실행 (DB 연동 전 임시).
 * .env.local 에 LOCAL_MODE=true. Vercel 배포 환경에서는 데모 모드(DEMO_MODE=true)를 함께 켰을 때만 동작한다.
 */
export function isLocalMode(): boolean {
  return process.env.LOCAL_MODE === "true" && (!process.env.VERCEL || isDemoMode());
}

/**
 * 데모 모드 (화면 확인용 배포): Vercel 에서 가상 데이터로 로컬 모드를 실행한다.
 * 빌드 때 만든 데모 데이터(.demo/db.json)에서 시작하고, 입력한 내용은 서버의 임시 폴더에만 남아 서버가 다시 시작되면 사라진다.
 * Vercel 환경변수: LOCAL_MODE=true, DEMO_MODE=true, ALLOW_DRAFT_STANDARDS=true. 실제 회원 정보를 넣으면 안 된다.
 */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}
