#!/usr/bin/env node
/**
 * 브라우저 OCR(Tesseract.js) 실행 파일을 public/ocr 로 복사한다.
 * 기본 설정은 CDN(jsdelivr)에서 엔진·언어 데이터를 받으므로, 앱이 직접 제공해 외부 요청 없이 동작하게 한다.
 * 평가지 사진은 어디로도 전송하지 않는다 (브라우저 안에서만 처리).
 * npm install / dev / build 전에 자동 실행된다.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.cwd();
const out = join(root, "public", "ocr");
const files = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  // OEM LSTM_ONLY 로 실행하므로 lstm 코어만 필요 (브라우저 기능에 따라 하나를 고른다)
  ["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "core/tesseract-core-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "core/tesseract-core-simd-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "core/tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
  // PDF 평가지: 첫 페이지를 브라우저에서 이미지로 그린 뒤 OCR 한다 (pdf.js)
  ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "pdf/pdf.worker.min.mjs"],
];
// PDF 안의 글꼴(한글 CMap·표준 글꼴)을 그리는 데 필요한 폴더
const dirs = [
  ["node_modules/pdfjs-dist/cmaps", "pdf/cmaps"],
  ["node_modules/pdfjs-dist/standard_fonts", "pdf/standard_fonts"],
  // 스캔 PDF의 JPEG2000·JBIG2 이미지 디코더, 색 프로필
  ["node_modules/pdfjs-dist/wasm", "pdf/wasm"],
  ["node_modules/pdfjs-dist/iccs", "pdf/iccs"],
];

let copied = 0;
for (const [src, dst] of files) {
  const from = join(root, src);
  const to = join(out, dst);
  if (!existsSync(from)) {
    console.error(`[ocr] ${src} 가 없습니다. npm install 을 먼저 실행하세요.`);
    process.exit(1);
  }
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  copied++;
}
for (const [src, dst] of dirs) {
  const from = join(root, src);
  const to = join(out, dst);
  if (!existsSync(from)) {
    console.error(`[ocr] ${src} 가 없습니다. npm install 을 먼저 실행하세요.`);
    process.exit(1);
  }
  if (existsSync(to)) continue;
  cpSync(from, to, { recursive: true });
  copied++;
}
if (copied) console.log(`[ocr] public/ocr 에 OCR 엔진 파일 ${copied}개를 복사했습니다.`);
