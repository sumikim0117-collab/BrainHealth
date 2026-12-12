/** 배포 버전 정보 (next.config.ts 에서 빌드할 때 정해진다) */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0";
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
export const BUILD_COMMIT = process.env.NEXT_PUBLIC_BUILD_COMMIT ?? "";
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? "";

export type VersionInfo = { version: string; buildId: string; commit: string; builtAt: string };

export const versionInfo = (): VersionInfo => ({ version: APP_VERSION, buildId: BUILD_ID, commit: BUILD_COMMIT, builtAt: BUILD_TIME });

/** 화면 표시용: v0.1.0 (abc1234) */
export const versionLabel = () => `v${APP_VERSION}${BUILD_COMMIT ? ` (${BUILD_COMMIT})` : ""}`;
