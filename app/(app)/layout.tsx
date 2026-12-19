import { redirect } from "next/navigation";
import { BUILD_TIME, versionLabel } from "@/lib/version";
import { Icon } from "@/components/icons";
import { SideNav, type NavItem } from "@/components/nav";
import { InstallAppButton } from "@/components/pwa";
import { getContext } from "@/lib/auth/context";
import { allowDraft } from "@/lib/env";
import { ROLE_LABELS } from "@/lib/labels";
import { logoutAction, switchOrgAction } from "../(auth)/actions";

const ORG_NAV: NavItem[] = [
  { href: "/", label: "대시보드", icon: "dashboard" },
  { href: "/members", label: "회원 관리", icon: "users" },
  { href: "/assessments", label: "측정·평가", icon: "clipboard" },
  { href: "/plans", label: "맞춤 운동 프로그램", icon: "dumbbell" },
  { href: "/programs", label: "프로그램 운영", icon: "calendar" },
  { href: "/statistics", label: "성과분석", icon: "chart" },
  { href: "/exercises", label: "운동 콘텐츠", icon: "book" },
];
const ORG_ADMIN_NAV: NavItem[] = [
  { href: "/organization", label: "기관 관리", icon: "building" },
  { href: "/audit", label: "접근 기록", icon: "history" },
];
const SYSTEM_NAV: NavItem[] = [
  { href: "/admin/organizations", label: "기관 승인", icon: "building" },
  { href: "/admin/users", label: "계정·소속 관리", icon: "users" },
  { href: "/admin/standards", label: "평가 기준 DB", icon: "database" },
  { href: "/admin/exercises", label: "운동 콘텐츠 DB", icon: "book" },
  { href: "/admin/rules", label: "추천 규칙", icon: "rules" },
  { href: "/audit", label: "시스템 기록", icon: "history" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContext();
  const isSystem = ctx.role === "system_admin";
  if (!isSystem && (!ctx.role || ctx.org?.status !== "approved")) redirect("/pending");

  const items = isSystem ? SYSTEM_NAV : ctx.role === "org_admin" ? [...ORG_NAV, ...ORG_ADMIN_NAV] : ORG_NAV;
  // 여러 기관에 소속된 강사: 작업 기관 전환
  const switchable = isSystem ? [] : ctx.memberships.filter((m) => m.org_status === "approved");

  return (
    <div className="min-h-screen lg:flex">
      <aside className="no-print border-b border-slate-200 bg-white px-4 pt-4 pb-2 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[248px] lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0 lg:px-4 lg:py-6">
        <div className="mb-3 flex items-center justify-between gap-3 lg:mb-6 lg:px-2">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white">
              <Icon name="brain" className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] leading-5 font-bold text-brand-700">BrainHealth</p>
              <p className="truncate text-xs text-slate-500">{isSystem ? "시스템 관리" : ctx.org?.name}</p>
            </div>
          </div>
          {/* 작은 화면: 앱 설치·로그아웃을 상단에 */}
          <div className="flex items-center gap-2 lg:hidden">
            <InstallAppButton variant="compact" placement="down" />
            <form action={logoutAction}>
              <button className="btn-secondary btn-sm">로그아웃</button>
            </form>
          </div>
        </div>
        {switchable.length > 1 && (
          <form action={switchOrgAction} className="mb-3 flex gap-2 lg:mx-2 lg:mb-4">
            <select name="organization_id" defaultValue={ctx.org?.id} className="input !min-h-8 !py-1 text-xs" aria-label="작업 기관">
              {switchable.map((m) => (
                <option key={m.organization_id} value={m.organization_id}>
                  {m.org_name}
                </option>
              ))}
            </select>
            <button className="btn-secondary btn-sm shrink-0">전환</button>
          </form>
        )}
        {allowDraft() && (
          <p className="mb-3 inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 lg:mx-2 lg:mb-4" title="전문가 승인 전(초안) 평가 기준·추천 규칙·운동 콘텐츠를 사용 중입니다.">
            개발 모드 · 초안 기준 사용
          </p>
        )}
        <SideNav items={items} />
        <div className="mt-auto hidden border-t border-slate-200 pt-4 lg:block">
          <div className="rounded-lg bg-slate-50 px-3 py-3">
            <p className="text-sm font-semibold text-slate-900">{ctx.name}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {ctx.role ? ROLE_LABELS[ctx.role] : ""}
              {!isSystem && ctx.org ? ` · ${ctx.org.name}` : ""}
            </p>
          </div>
          <InstallAppButton className="mt-2" />
          <form action={logoutAction}>
            <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <Icon name="logout" className="h-5 w-5" />
              로그아웃
            </button>
          </form>
          <p className="mt-2 px-3 font-mono text-[11px] text-slate-400" title={BUILD_TIME ? `배포 ${BUILD_TIME}` : undefined}>
            {versionLabel()}
          </p>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-[var(--page-pad)]">
        <div className="mx-auto max-w-[1360px]">{children}</div>
      </main>
    </div>
  );
}
