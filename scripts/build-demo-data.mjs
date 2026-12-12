#!/usr/bin/env node
/**
 * 데모 모드 배포용 가상 데이터 만들기 → .demo/db.json
 *
 * Vercel 에서는 서버가 여러 대 떠도 모두 같은 데이터·계정(같은 ID, 같은 로그인 서명 키)에서 시작해야 하므로,
 * 빌드할 때 한 번 만들어 배포에 포함한다. 서버는 처음 요청 때 이 파일을 /tmp 로 복사해 쓴다 (lib/local/store.ts).
 *
 * DEMO_MODE=true 일 때만 동작한다 (npm run build 전에 자동 실행). 직접 만들려면: DEMO_MODE=true node scripts/build-demo-data.mjs
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

if (process.env.DEMO_MODE !== "true") process.exit(0);

const root = process.cwd();
const outDir = join(root, ".demo");
const entry = join(root, ".seed", "demo-data-entry.mjs");
mkdirSync(join(root, ".seed"), { recursive: true });
// 이전 데이터를 지우고 새로 만든다 (이 스크립트가 만든 폴더만)
if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });

await build({
  stdin: {
    contents: `import { getStore } from "@/lib/local/store";\nawait getStore();\n`,
    resolveDir: root,
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  tsconfig: join(root, "tsconfig.json"),
  outfile: entry,
  logLevel: "warning",
});

// server-only 는 react-server 조건에서 빈 모듈이 된다
execFileSync(process.execPath, ["--conditions=react-server", entry], {
  stdio: "inherit",
  env: { ...process.env, LOCAL_DATA_DIR: outDir },
});

const file = join(outDir, "db.json");
if (!existsSync(file)) {
  console.error("[demo] 데모 데이터를 만들지 못했습니다.");
  process.exit(1);
}
console.log(`[demo] 데모 데이터 생성: .demo/db.json (${Math.round(statSync(file).size / 1024)} KB)`);
