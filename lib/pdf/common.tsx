import "server-only";
import path from "node:path";
import { Font, StyleSheet, Text, View, Image } from "@react-pdf/renderer";
import { NON_DIAGNOSTIC_NOTICE } from "@/lib/labels";

let registered = false;
export function ensureFonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "lib", "pdf", "fonts");
  Font.register({
    family: "NanumGothic",
    fonts: [
      { src: path.join(dir, "NanumGothic-Regular.ttf"), fontWeight: "normal" },
      { src: path.join(dir, "NanumGothic-Bold.ttf"), fontWeight: "bold" },
    ],
  });
  // 한글 단어 중간에 하이픈이 들어가지 않도록
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

export const s = StyleSheet.create({
  page: { fontFamily: "NanumGothic", fontSize: 9.5, padding: 36, paddingBottom: 56, color: "#0f172a", lineHeight: 1.45 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1.5, borderBottomColor: "#1f7a68", paddingBottom: 8, marginBottom: 12 },
  orgName: { fontSize: 10, color: "#475569" },
  title: { fontSize: 16, fontWeight: "bold" },
  h2: { fontSize: 11, fontWeight: "bold", marginTop: 9, marginBottom: 4, color: "#134f43" },
  small: { fontSize: 8, color: "#64748b" },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", borderWidth: 0.5, borderColor: "#cbd5e1" },
  infoCell: { width: "25%", paddingVertical: 3, paddingHorizontal: 5, borderWidth: 0.5, borderColor: "#e2e8f0" },
  infoLabel: { fontSize: 7.5, color: "#64748b" },
  table: { borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: "#cbd5e1" },
  tr: { flexDirection: "row" },
  th: { backgroundColor: "#f1f5f9", fontWeight: "bold", paddingVertical: 3, paddingHorizontal: 4, borderRightWidth: 0.5, borderBottomWidth: 0.5, borderColor: "#cbd5e1", fontSize: 8.5 },
  td: { paddingVertical: 3, paddingHorizontal: 4, borderRightWidth: 0.5, borderBottomWidth: 0.5, borderColor: "#cbd5e1", fontSize: 8.5 },
  box: { borderWidth: 0.5, borderColor: "#cbd5e1", borderRadius: 3, padding: 8, marginTop: 4 },
  warn: { backgroundColor: "#fef3c7", padding: 6, borderRadius: 3, marginTop: 6, fontSize: 8.5 },
  footer: { position: "absolute", bottom: 22, left: 36, right: 36, fontSize: 7.5, color: "#64748b", borderTopWidth: 0.5, borderTopColor: "#cbd5e1", paddingTop: 5 },
  watermark: { position: "absolute", top: 300, left: 90, fontSize: 48, color: "#f59e0b", opacity: 0.18, transform: "rotate(-30deg)" },
});

export function PdfHeader({ orgName, title, logo }: { orgName: string; title: string; logo?: Buffer | null }) {
  return (
    <View style={s.header} fixed>
      <View>
        <Text style={s.orgName}>{orgName}</Text>
        <Text style={s.title}>{title}</Text>
      </View>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      {logo ? <Image src={{ data: logo, format: "png" }} style={{ height: 32, maxWidth: 120, objectFit: "contain" }} /> : null}
    </View>
  );
}

/**
 * 하단 안내문 + 출력일.
 * 이 환경의 react-pdf 4.x는 render 콜백 텍스트(쪽 번호)를 그리지 않으므로 정적 텍스트만 쓴다.
 * 각 보고서는 A4 한 쪽에 맞게 구성한다.
 */
export function PdfFooter({ notice = NON_DIAGNOSTIC_NOTICE }: { notice?: string }) {
  const printed = new Date().toISOString().slice(0, 10);
  return (
    <View style={s.footer} fixed>
      <Text>{notice}</Text>
      <Text style={{ textAlign: "right" }}>출력일 {printed}</Text>
    </View>
  );
}

/** 나눔고딕에 없는 기호를 대체한다 (예: U+2212 빼기 기호, 아래첨자 i) */
export function pdfSafe(text: string): string {
  return text.replace(/−/g, "-").replace(/ᵢ/g, "i");
}

export function Cell({ w, children, head, align }: { w: string | number; children: React.ReactNode; head?: boolean; align?: "left" | "right" | "center" }) {
  return (
    <View style={[head ? s.th : s.td, { width: w }]}>
      <Text style={{ textAlign: align ?? "left" }}>{children}</Text>
    </View>
  );
}

/** 측정값·기준선 막대 (단일 계열, 상태는 옆 칸의 글자로 표시) */
export function PdfBar({ value, cutoff }: { value: number | null; cutoff: number | null | undefined }) {
  if (value === null || cutoff == null) return <Text style={s.small}>—</Text>;
  const max = Math.max(value, cutoff ?? 0) * 1.25 || 1;
  const w = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <View style={{ height: 10, position: "relative", marginTop: 2 }}>
      <View style={{ position: "absolute", top: 3, left: 0, right: 0, height: 4, backgroundColor: "#e2e8f0", borderRadius: 2 }} />
      <View style={{ position: "absolute", top: 3, left: 0, width: w(value), height: 4, backgroundColor: "#64748b", borderRadius: 2 }} />
      {cutoff != null && <View style={{ position: "absolute", top: 0, left: w(cutoff), width: 1.2, height: 10, backgroundColor: "#0f172a" }} />}
    </View>
  );
}

export function pdfResponse(buf: Buffer, filename: string) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
