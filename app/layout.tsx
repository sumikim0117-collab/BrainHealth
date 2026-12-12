import type { Metadata, Viewport } from "next";
import { Noto_Sans_KR, Source_Code_Pro } from "next/font/google";
import { PwaRegister } from "@/components/pwa";
import { UpdateChecker } from "@/components/update-checker";
import "./globals.css";

// next/font 는 빌드 때 글꼴을 받아 앱이 직접 제공한다 (사용자 브라우저는 Google에 요청하지 않음)
const notoSansKr = Noto_Sans_KR({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-noto-sans-kr",
});
const sourceCodePro = Source_Code_Pro({
  weight: ["400", "500"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-source-code-pro",
});

export const metadata: Metadata = {
  title: "Brain Health 기관용 건강관리",
  description: "시니어 기관용 브레인 헬스 건강관리 플랫폼",
  applicationName: "BrainHealth",
  // 아이폰·아이패드 홈 화면에 추가했을 때 앱처럼 (주소창 없이) 열린다
  appleWebApp: { capable: true, title: "BrainHealth", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#002046",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${notoSansKr.variable} ${sourceCodePro.variable}`}>
      <body>
        {children}
        <UpdateChecker />
        <PwaRegister />
      </body>
    </html>
  );
}
