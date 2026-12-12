import { BUILD_ID } from "@/lib/version";

/**
 * 서비스 워커 (/sw.js): 설치형 앱(PWA) 동작과 오프라인 안내.
 *
 * 개인정보 보호 원칙: 회원·평가 화면(HTML), API, PDF·CSV 는 기기에 저장(캐시)하지 않는다. 항상 서버에서 받는다.
 * 저장하는 것은 이름에 해시가 붙은 정적 파일(_next/static), 아이콘, OCR 엔진 파일뿐이다.
 * 배포마다 BUILD_ID 가 바뀌어 이 파일 내용도 바뀌므로, 브라우저가 새 서비스 워커를 설치하고 이전 캐시를 지운다.
 */
export const dynamic = "force-static";

const OFFLINE_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#002046"><title>오프라인 · BrainHealth</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#faf9fd;font-family:system-ui,-apple-system,"Noto Sans KR",sans-serif;color:#1a1b1e}
main{max-width:360px;padding:32px 24px;text-align:center}img{width:64px;height:64px;border-radius:14px}h1{font-size:20px;margin:20px 0 8px}p{font-size:15px;line-height:1.6;color:#44474e;margin:0 0 24px}
button{background:#002046;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:15px;font-weight:600}</style></head>
<body><main><img src="/icons/icon-192.png" alt=""><h1>인터넷에 연결되어 있지 않습니다</h1><p>회원 정보와 평가 기록은 보안을 위해 기기에 저장하지 않으므로, 연결된 상태에서만 볼 수 있습니다.</p>
<button onclick="location.reload()">다시 시도</button></main><script>addEventListener("online",()=>location.reload())</script></body></html>`;

// 개발 서버는 파일 이름이 그대로인 채 내용이 바뀌므로 저장하지 않는다
const DEV = process.env.NODE_ENV !== "production";

const SW = `// BrainHealth service worker · build ${BUILD_ID}
const DEV = ${DEV};
const CACHE = "bh-static-${BUILD_ID}";
const OFFLINE_URL = "/__offline";
const PRECACHE = ["/icons/icon-192.png", "/icons/icon-512.png", "/manifest.webmanifest"];
const OFFLINE_HTML = ${JSON.stringify(OFFLINE_HTML)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll(PRECACHE);
      await cache.put(OFFLINE_URL, new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bh-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 해시가 붙어 내용이 바뀌지 않는 정적 파일만 저장해 둔다
// (개발 서버의 _next/static 은 이름이 그대로인 채 내용이 바뀌므로 제외)
const isStatic = (url) =>
  url.pathname.startsWith("/icons/") ||
  url.pathname.startsWith("/ocr/") ||
  (!DEV && url.pathname.startsWith("/_next/static/"));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 화면 이동: 항상 서버에서 받는다 (저장하지 않음). 연결이 없을 때만 오프라인 안내.
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  if (isStatic(url)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === "basic") cache.put(req, res.clone());
        return res;
      }),
    );
  }
  // 그 밖(API, PDF·CSV, 서버 액션, 화면 데이터)은 서비스 워커가 관여하지 않는다
});
`;

export function GET() {
  return new Response(SW, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      // 브라우저가 매번 새 버전을 확인하도록
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
