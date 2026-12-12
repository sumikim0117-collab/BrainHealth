#!/usr/bin/env node
/**
 * 앱(PWA) 아이콘 생성: 사이드바 로고와 같은 남색 바탕 + 흰색 뇌 아이콘.
 * 결과물(public/icons, app/icon.svg)은 저장소에 포함되어 있으므로 아이콘을 바꿀 때만 실행한다: node scripts/make-icons.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const NAVY = "#002046";
// components/icons.tsx 의 brain 아이콘 (24×24 기준 선 아이콘)
const BRAIN =
  "M12 4.5a2.5 2.5 0 0 0-4.96-.46 2.5 2.5 0 0 0-1.98 3 2.5 2.5 0 0 0-1.32 4.24 3 3 0 0 0 .34 5.58 2.5 2.5 0 0 0 2.96 3.08A2.5 2.5 0 0 0 12 19.5zM12 4.5a2.5 2.5 0 0 1 4.96-.46 2.5 2.5 0 0 1 1.98 3 2.5 2.5 0 0 1 1.32 4.24 3 3 0 0 1-.34 5.58 2.5 2.5 0 0 1-2.96 3.08A2.5 2.5 0 0 1 12 19.5zM12 4.5v15";

/** size: 캔버스, glyph: 아이콘이 차지하는 비율, radius: 모서리 둥글기 비율 (0 = 꽉 찬 사각형) */
function svg(size, glyph, radius) {
  const g = size * glyph;
  const scale = g / 24;
  const off = (size - g) / 2;
  const r = size * radius;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${r}" fill="${NAVY}"/>
  <g transform="translate(${off} ${off}) scale(${scale})" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${BRAIN}"/></g>
</svg>`;
}

mkdirSync("public/icons", { recursive: true });
const png = (name, size, glyph, radius) => sharp(Buffer.from(svg(size, glyph, radius))).png().toFile(`public/icons/${name}`);

await Promise.all([
  // 일반 아이콘 (설치 목록·바탕화면)
  png("icon-192.png", 192, 0.62, 0.22),
  png("icon-512.png", 512, 0.62, 0.22),
  // 마스크 아이콘: 안드로이드가 원·둥근 사각형으로 잘라내므로 바탕을 꽉 채우고 가운데 안전 영역(80%) 안에 둔다
  png("maskable-192.png", 192, 0.5, 0),
  png("maskable-512.png", 512, 0.5, 0),
  // iOS 홈 화면 (iOS가 모서리를 둥글게 자른다)
  png("apple-touch-icon.png", 180, 0.6, 0),
]);
// 브라우저 탭 아이콘
writeFileSync("app/icon.svg", svg(64, 0.7, 0.22));
console.log("아이콘 생성 완료: public/icons/*, app/icon.svg");
