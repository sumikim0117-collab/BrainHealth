/**
 * 데모용 가상 데이터 생성 (개발·시연 전용, 운영 DB에서 실행 금지)
 *
 *   npm run seed:demo
 *
 * 생성 내용은 lib/demo/seed.ts 참고.
 * 필요한 환경변수 (.env.local): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * 선택: DEMO_PASSWORD (없으면 무작위 생성 후 화면에 한 번 출력), ALLOW_DRAFT_STANDARDS
 * (LOCAL_MODE 에서는 필요 없다. 앱 첫 실행 때 같은 데이터를 자동으로 만든다.)
 */
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { seedDemo } from "@/lib/demo/seed";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error(".env.local에 NEXT_PUBLIC_SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 설정하세요.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const password = process.env.DEMO_PASSWORD || `Demo-${randomBytes(6).toString("hex")}1`;

seedDemo(db, { password, log: (m) => console.log(m) })
  .then(() => {
    if (!process.env.DEMO_PASSWORD) console.log(`  초기 비밀번호 (이번에만 표시): ${password}`);
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
