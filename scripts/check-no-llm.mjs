#!/usr/bin/env node
/**
 * CI 정책 검사 (개발계획서 1.3 원칙 5, 5.5, 6.1)
 *  1. 외부 생성형 AI SDK·API 사용 금지 (외부 생성형 AI 호출 0회)
 *  2. service_role 클라이언트는 허용된 파일에서만 import
 *  3. 클라이언트 컴포넌트에서 서버 전용 키·모듈 참조 금지
 *  4. 마이그레이션의 모든 public 테이블에 RLS 활성화
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const errors = [];

const BANNED_PACKAGES = [/^openai$/, /^@anthropic-ai\//, /^@google\/generative-ai$/, /^@google\/genai$/, /^langchain/, /^@langchain\//, /^cohere-ai$/, /^@mistralai\//, /^ai$/, /^@ai-sdk\//, /^ollama$/];
const BANNED_TEXT = [/api\.openai\.com/i, /OPENAI_API_KEY/, /ANTHROPIC_API_KEY/, /generativelanguage\.googleapis\.com/, /GEMINI_API_KEY/];
const ADMIN_ALLOWED = [join("app", "(app)", "admin", "users", "actions.ts"), join("lib", "data", "accounts.ts")];

// 1-a. 의존성
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
  if (BANNED_PACKAGES.some((r) => r.test(dep))) errors.push(`금지된 외부 생성형 AI 패키지: ${dep}`);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", ".git", "scripts"].includes(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

for (const file of walk(root)) {
  const rel = relative(root, file);
  const src = readFileSync(file, "utf8");
  // 1-b. 소스 내 외부 AI 호출 흔적
  for (const r of BANNED_TEXT) if (r.test(src)) errors.push(`${rel}: 외부 생성형 AI 호출 흔적 (${r})`);
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    if (BANNED_PACKAGES.some((r) => r.test(m[1]))) errors.push(`${rel}: 금지된 패키지 import ${m[1]}`);
  }
  // 2. service_role 클라이언트 사용처
  if (/@\/lib\/supabase\/admin/.test(src) && !ADMIN_ALLOWED.includes(rel)) {
    errors.push(`${rel}: service_role 클라이언트(lib/supabase/admin)는 허용된 파일에서만 사용할 수 있습니다.`);
  }
  // 3. 클라이언트 컴포넌트의 서버 전용 참조
  if (/^\s*["']use client["']/.test(src)) {
    if (/SUPABASE_SERVICE_ROLE_KEY|@\/lib\/supabase\/(admin|server)|@\/lib\/audit|@\/lib\/data\//.test(src)) {
      errors.push(`${rel}: 클라이언트 컴포넌트에서 서버 전용 모듈·키를 참조합니다.`);
    }
  }
  if (/NEXT_PUBLIC_[A-Z_]*SERVICE/.test(src)) errors.push(`${rel}: 서비스 키에 NEXT_PUBLIC_ 접두사를 쓰면 브라우저에 노출됩니다.`);
}

// 4. RLS
const migDir = join(root, "supabase", "migrations");
const sql = readdirSync(migDir)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(join(migDir, f), "utf8"))
  .join("\n");
const tables = [...sql.matchAll(/create table public\.(\w+)/gi)].map((m) => m[1]);
for (const t of tables) {
  if (!new RegExp(`alter table public\\.${t}\\s+enable row level security`, "i").test(sql)) {
    errors.push(`테이블 public.${t}에 RLS가 활성화되지 않았습니다.`);
  }
}

if (errors.length) {
  console.error("정책 검사 실패:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`정책 검사 통과: 외부 생성형 AI 의존성 없음, service_role 사용처 제한, 테이블 ${tables.length}개 RLS 활성화`);
