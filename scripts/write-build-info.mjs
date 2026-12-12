#!/usr/bin/env node
/**
 * 배포 식별자를 빌드 시작 때 한 번만 정해 .build-info.json 에 적는다 (npm run build 전에 자동 실행).
 * next.config.ts 는 빌드 중 여러 번 읽히므로, 그 안에서 시각으로 만들면 화면과 서버의 식별자가 달라질 수 있다.
 */
import { writeFileSync } from "node:fs";

const builtAt = new Date();
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7);
const buildId = process.env.VERCEL_DEPLOYMENT_ID || `${commit || "local"}-${builtAt.getTime().toString(36)}`;
writeFileSync(".build-info.json", JSON.stringify({ buildId, commit, builtAt: builtAt.toISOString() }) + "\n");
console.log(`[build] 배포 식별자 ${buildId}`);
