"use client";

/**
 * MoCA 평가지 사진 → OCR → 영역별 점수·총점 자동 입력.
 * - 사진은 브라우저 안에서만 처리한다. 서버로 보내거나 저장하지 않는다 (file input 에 name 이 없어 폼 제출에도 포함되지 않음).
 * - OCR 엔진·언어 데이터는 앱이 직접 제공한다 (public/ocr, scripts/copy-ocr-assets.mjs).
 * - 손글씨 인식은 틀릴 수 있으므로, 읽은 값은 입력칸에 채우기만 하고 담당자가 사진과 대조해 확인해야 저장된다.
 */
import { useEffect, useRef, useState } from "react";
import type { Worker } from "tesseract.js";
import { Icon } from "@/components/icons";
import { MOCA_DOMAINS, MOCA_TOTAL_MAX, mocaMatchedCount, parseMocaOcr, type MocaOcrResult } from "@/lib/moca";

type Phase = { kind: "idle" } | { kind: "working"; message: string; progress: number } | { kind: "done"; result: MocaOcrResult; text: string } | { kind: "error"; message: string };

const HIGHLIGHT = ["ring-2", "ring-amber-400", "bg-amber-50"];

let workerPromise: Promise<Worker> | null = null;
let progressListener: ((status: string, p: number) => void) | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker, OEM }) =>
      createWorker("eng", OEM.LSTM_ONLY, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr/core",
        langPath: "/ocr/lang",
        logger: (m) => progressListener?.(m.status, m.progress),
      }),
    );
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

/**
 * 사진 준비: 방향(EXIF·회전) 보정과 큰 사진 축소.
 * enhance 이면 회색조·명암 늘리기도 한다 (어두운 사진에 도움이 되지만 깨끗한 사진은 오히려 나빠질 수 있어 둘 다 읽어 본다).
 */
async function preprocess(file: File, rotation: number, enhance: boolean): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const longSide = Math.max(bmp.width, bmp.height);
  const scale = Math.min(1, 2400 / longSide);
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const rotated = rotation % 180 !== 0;
  const canvas = document.createElement("canvas");
  canvas.width = rotated ? h : w;
  canvas.height = rotated ? w : h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  bmp.close();
  if (!enhance) return canvas;

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = y;
    hist[Math.round(y)]++;
  }
  // 상하위 1%를 잘라 명암 범위를 늘린다 (조명이 어두운 사진 보정)
  const total = d.length / 4;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.01; hi--);
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const PDF_BASE = "/ocr/pdf/";

/**
 * PDF 평가지: 첫 페이지를 브라우저 안에서 PNG 이미지로 그린다 (pdf.js, 외부 전송 없음).
 * 이후 과정(보정·회전·OCR)은 사진과 같다.
 */
async function pdfToImage(f: File): Promise<{ image: File; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = PDF_BASE + "pdf.worker.min.mjs";
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(await f.arrayBuffer()),
      cMapUrl: PDF_BASE + "cmaps/",
      cMapPacked: true,
      standardFontDataUrl: PDF_BASE + "standard_fonts/",
      wasmUrl: PDF_BASE + "wasm/",
      iccUrl: PDF_BASE + "iccs/",
      enableXfa: false,
    }).promise;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") throw new Error("암호가 걸린 PDF는 읽을 수 없습니다. 암호를 해제한 파일이나 사진으로 올려 주세요.");
    throw new Error("PDF 파일을 열 수 없습니다. 파일이 손상되지 않았는지 확인하세요.");
  }
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    // 사진과 같은 해상도(긴 변 2400px)로 그린다
    const viewport = page.getViewport({ scale: 2400 / Math.max(base.width, base.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PDF를 이미지로 바꾸지 못했습니다."))), "image/png"),
    );
    return { image: new File([blob], f.name.replace(/.pdf$/i, "") + ".png", { type: "image/png" }), pages: doc.numPages };
  } finally {
    void doc.destroy();
  }
}

const isPdf = (f: File) => f.type === "application/pdf" || /.pdf$/i.test(f.name);

export function MocaOcr() {
  const rootRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [applied, setApplied] = useState(false);
  const [pdfNote, setPdfNote] = useState<string | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const form = () => rootRef.current?.closest("form") ?? null;
  const input = (name: string) => form()?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;

  function fill(result: MocaOcrResult) {
    const f = form();
    if (!f) return;
    const include = input("MOCA__include") as HTMLInputElement | null;
    if (include) include.checked = true;
    const status = input("MOCA__status");
    if (status) status.value = "completed";
    const set = (name: string, v: number | null) => {
      const el = input(name);
      if (!el) return;
      el.classList.remove(...HIGHLIGHT);
      if (v === null) return;
      el.value = String(v);
      el.classList.add(...HIGHLIGHT);
    };
    for (const d of MOCA_DOMAINS) set(`MOCA__${d.key}`, result.scores[d.key]);
    set("MOCA__value", result.total);
    setApplied(true);
  }

  async function run(f: File, rot: number) {
    setPhase({ kind: "working", message: "사진 보정 중", progress: 0 });
    try {
      progressListener = (status, p) =>
        setPhase({ kind: "working", message: status.includes("recogniz") ? "글자 인식 중" : "OCR 엔진 준비 중 (처음 한 번은 시간이 걸립니다)", progress: p });
      const worker = await getWorker();
      // 원본·보정 이미지 × (흩어진 글자 모드 11, 자동 레이아웃 모드 3) 중 가장 많이 읽은 결과. 모두 읽으면 바로 멈춘다.
      let best: { result: MocaOcrResult; text: string } | null = null;
      const attempts = [
        { enhance: false, psm: "11" },
        { enhance: true, psm: "11" },
        { enhance: false, psm: "3" },
        { enhance: true, psm: "3" },
      ];
      const canvases = new Map<boolean, HTMLCanvasElement>();
      for (const { enhance, psm } of attempts) {
        if (!canvases.has(enhance)) canvases.set(enhance, await preprocess(f, rot, enhance));
        const canvas = canvases.get(enhance)!;
        await worker.setParameters({ tessedit_pageseg_mode: psm as never });
        const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
        const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => ({ text: w.text, ...w.bbox })))));
        // 텍스트의 "점수/만점" 패턴과 오른쪽 점수 열 위치 중 더 많이 읽은 쪽
        const result = parseMocaOcr({ text: data.text, words, pageWidth: canvas.width });
        if (!best || mocaMatchedCount(result) > mocaMatchedCount(best.result)) best = { result, text: data.text };
        if (mocaMatchedCount(best.result) === MOCA_DOMAINS.length + 1) break;
      }
      progressListener = null;
      setPhase({ kind: "done", ...best! });
      fill(best!.result);
    } catch (e) {
      progressListener = null;
      setPhase({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** 파일을 고르거나 끌어다 놓거나 붙여 넣으면 바로 OCR 시작 (PDF는 첫 페이지를 이미지로 바꿔 읽는다) */
  async function start(f: File | null | undefined) {
    if (!f || phase.kind === "working") return;
    let image = f;
    let note: string | null = null;
    if (isPdf(f)) {
      setPhase({ kind: "working", message: "PDF 첫 페이지를 이미지로 변환 중", progress: 0 });
      try {
        const r = await pdfToImage(f);
        image = r.image;
        if (r.pages > 1) note = `PDF가 ${r.pages}쪽입니다. 첫 페이지만 읽었습니다. 점수가 다른 쪽에 있으면 그 쪽만 따로 올려 주세요.`;
      } catch (e) {
        setPhase({ kind: "error", message: e instanceof Error ? e.message : String(e) });
        return;
      }
    } else if (!f.type.startsWith("image/")) {
      setPhase({ kind: "error", message: "이미지(JPG·PNG 등) 또는 PDF 파일만 사용할 수 있습니다." });
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(image);
    setPreview(URL.createObjectURL(image));
    setPdfNote(note);
    setRotation(0);
    void run(image, 0);
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    void start(f);
  }

  // 캡처 화면·스캔 이미지를 Ctrl+V 로 붙여 넣어도 바로 읽는다 (이미지가 있을 때만 가로챈다)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const img = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/") || isPdf(x));
      if (!img || !rootRef.current?.closest("details")?.open) return;
      e.preventDefault();
      void start(img);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  function rotate() {
    if (!file) return;
    const r = (rotation + 90) % 360;
    setRotation(r);
    void run(file, r);
  }

  function clear() {
    for (const d of [...MOCA_DOMAINS.map((x) => x.key), "value"]) input(`MOCA__${d}`)?.classList.remove(...HIGHLIGHT);
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setPhase({ kind: "idle" });
    setApplied(false);
    setPdfNote(null);
  }

  const working = phase.kind === "working";

  return (
    <div
      ref={rootRef}
      className={`mb-4 rounded-xl border-2 border-dashed p-3 transition-colors ${dragging ? "border-brand-600 bg-brand-100/60" : "border-brand-600/30 bg-brand-50/60"}`}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void start(e.dataTransfer.files?.[0]);
      }}
    >
      {!file && !working && (
        <p className="mb-2 text-sm text-slate-700">
          <span className="font-semibold">MoCA 평가지 자동 입력</span> · 사진·PDF 파일을 올리거나 이 영역에 끌어다 놓으면 바로 읽어 아래 칸을 채웁니다. 화면 캡처는 Ctrl+V로 붙여 넣어도 됩니다.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-primary btn-sm" disabled={working} onClick={() => uploadRef.current?.click()}>
          <Icon name="upload" className="h-4 w-4" />
          평가지 파일 업로드
        </button>
        <button type="button" className="btn-secondary btn-sm" disabled={working} onClick={() => cameraRef.current?.click()}>
          <Icon name="camera" className="h-4 w-4" />
          카메라로 촬영
        </button>
        {file && (
          <>
            <button type="button" className="btn-secondary btn-sm" disabled={working} onClick={rotate}>
              ↻ 90° 돌려서 다시 읽기
            </button>
            <button type="button" className="btn-secondary btn-sm" disabled={working} onClick={clear}>
              사진 지우기
            </button>
          </>
        )}
        <span className="text-xs text-slate-500">사진·PDF는 이 기기에서만 처리하며 서버로 보내거나 저장하지 않습니다.</span>
        {/* name 이 없으므로 폼 제출에 포함되지 않는다 */}
        <input ref={uploadRef} type="file" accept="image/*,application/pdf,.pdf" className="hidden" onChange={onFile} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      </div>

      {working && (
        <div className="mt-3 text-sm text-slate-600">
          {phase.message}… {Math.round(phase.progress * 100)}%
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-200">
            <div className="h-full bg-brand-600 transition-all" style={{ width: `${Math.round(phase.progress * 100)}%` }} />
          </div>
        </div>
      )}
      {phase.kind === "error" && <p className="alert-error mt-3">파일을 읽지 못했습니다: {phase.message}</p>}
      {pdfNote && phase.kind !== "error" && <p className="alert-warn mt-3">{pdfNote}</p>}

      {(phase.kind === "done" || preview) && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="MoCA 평가지 사진" className="max-h-96 w-full rounded border border-slate-200 object-contain" style={{ transform: `rotate(${rotation}deg)` }} />
          )}
          {phase.kind === "done" && (
            <div className="text-sm">
              <table className="w-full">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1">영역</th>
                    <th className="py-1 text-right">읽은 점수</th>
                    <th className="py-1 pl-3">평가지 인식 내용</th>
                  </tr>
                </thead>
                <tbody>
                  {MOCA_DOMAINS.map((d) => (
                    <tr key={d.key} className="border-t border-slate-100">
                      <td className="py-1">{d.label}</td>
                      <td className={`py-1 text-right tabular-nums ${phase.result.scores[d.key] === null ? "text-rose-600" : ""}`}>
                        {phase.result.scores[d.key] ?? "?"} / {d.max}
                      </td>
                      <td className="py-1 pl-3 font-mono text-xs text-slate-500">{phase.result.evidence[d.key] ?? "-"}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 font-semibold">
                    <td className="py-1">총점</td>
                    <td className={`py-1 text-right tabular-nums ${phase.result.total === null ? "text-rose-600" : ""}`}>
                      {phase.result.total ?? "?"} / {MOCA_TOTAL_MAX}
                    </td>
                    <td className="py-1 pl-3 font-mono text-xs font-normal text-slate-500">{phase.result.evidence.total || "-"}</td>
                  </tr>
                </tbody>
              </table>
              {phase.result.consistent === true && <p className="alert-ok mt-2">영역 합계와 총점이 맞습니다. 그래도 사진과 한 번 더 대조하세요.</p>}
              {phase.result.warnings.length > 0 && (
                <ul className="alert-warn mt-2 list-disc pl-5">
                  {phase.result.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-500">읽은 값은 아래 입력칸에 주황색 테두리로 표시해 채웠습니다. 틀린 값은 직접 고치세요. 읽지 못한 칸은 비워 두었습니다.</p>
              <details className="mt-2 text-xs text-slate-500">
                <summary className="cursor-pointer">OCR 원문 보기</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2">{phase.text}</pre>
              </details>
            </div>
          )}
        </div>
      )}

      {applied && (
        <>
          <input type="hidden" name="MOCA__input_method" value="ocr" />
          <label className="mt-3 flex items-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900">
            <input type="checkbox" name="MOCA__ocr_confirmed" className="h-5 w-5" />
            평가지 사진과 입력값을 대조해 확인했습니다 (필수)
          </label>
        </>
      )}
    </div>
  );
}
