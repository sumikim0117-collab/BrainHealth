import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// 배포 버전 정보: 빌드할 때 한 번 정해져 화면(클라이언트)과 서버에 함께 들어간다.
// 열려 있는 브라우저는 /api/version 의 buildId 와 자기 buildId 를 비교해 새 배포를 알아챈다 (components/update-checker.tsx).
const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { version: string };
// 빌드: scripts/write-build-info.mjs 가 빌드 시작 때 한 번 정한 값 (next.config 는 빌드 중 여러 번 읽히므로 여기서 새로 만들면 안 된다)
// 개발 서버: 서버를 켤 때마다 새로 정한다
type BuildInfo = { buildId: string; commit: string; builtAt: string };
const buildInfoFile = join(process.cwd(), ".build-info.json");
const isBuild = process.env.npm_lifecycle_event === "build" || process.argv.includes("build");
const info: BuildInfo =
  isBuild && existsSync(buildInfoFile)
    ? (JSON.parse(readFileSync(buildInfoFile, "utf8")) as BuildInfo)
    : { buildId: `dev-${Date.now().toString(36)}`, commit: "", builtAt: new Date().toISOString() };
const { buildId, commit } = info;
const builtAt = info.builtAt;

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_BUILD_ID: buildId,
    NEXT_PUBLIC_BUILD_COMMIT: commit,
    NEXT_PUBLIC_BUILD_TIME: builtAt,
  },
  // react-pdf는 서버 번들에 포함하지 않고 Node 모듈로 불러온다.
  serverExternalPackages: ["@react-pdf/renderer"],
  // PDF 한글 폰트 파일을 Vercel 서버 함수에 포함한다.
  // 로컬·데모 모드: 테이블 구조를 마이그레이션 SQL 에서 읽고, 데모 데이터(.demo)에서 시작한다.
  outputFileTracingIncludes: {
    "/api/reports/**": ["./lib/pdf/fonts/**"],
    "/**": ["./supabase/migrations/**", "./.demo/**"],
  },
};

export default nextConfig;
