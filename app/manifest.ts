import type { MetadataRoute } from "next";

// 웹앱 설치 정보 (/manifest.webmanifest). 폰·태블릿 홈 화면에 앱처럼 설치된다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Brain Health 기관용 건강관리",
    short_name: "BrainHealth",
    description: "시니어 기관용 브레인 헬스 건강관리 플랫폼",
    lang: "ko",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#faf9fd",
    theme_color: "#002046",
    categories: ["health", "medical", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "회원 관리", url: "/members", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "측정·평가", url: "/assessments", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
