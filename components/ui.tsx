import Link from "next/link";
import { Icon, type IconName } from "./icons";

/** 상단 헤더 바: 제목 + 상태 배지 + 설명, 오른쪽에 주요 동작 */
export function PageHeader({
  title,
  description,
  actions,
  back,
  badge,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  badge?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      {back && (
        <Link href={back.href} className="no-print mb-1.5 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl leading-8 font-bold tracking-tight text-slate-900">{title}</h1>
            {badge}
          </div>
          {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
        </div>
        {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Card({
  title,
  actions,
  children,
  className = "",
}: {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg leading-[26px] font-semibold tracking-tight text-slate-900">{title}</h2>}
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  gray: "bg-slate-200 text-slate-700",
  green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-900",
  red: "bg-rose-100 text-rose-800",
  blue: "bg-brand-100 text-brand-700",
  brand: "bg-brand-100 text-brand-700",
} as const;

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-slate-500">{children}</p>;
}

/** KPI 카드: 제목·아이콘, 큰 수치와 보조 수치, 아래 설명 */
export function Stat({
  label,
  value,
  sub,
  inline,
  icon,
  href,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  /** 수치 옆 작은 보조 값 (예: "92 / 100명") */
  inline?: React.ReactNode;
  icon?: IconName;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[15px] font-semibold text-slate-700">{label}</p>
        {icon && <Icon name={icon} className="h-5 w-5 text-brand-600" />}
      </div>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
        <span className="text-4xl leading-[44px] font-bold tracking-tight text-slate-900 tabular-nums">{value}</span>
        {inline && <span className="text-xs text-slate-500">{inline}</span>}
      </p>
      {sub && <p className="mt-2 text-sm text-slate-600">{sub}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card block transition-colors hover:border-brand-200">
      {body}
    </Link>
  ) : (
    <div className="card">{body}</div>
  );
}

export function DraftNotice({ show, what = "평가 기준" }: { show: boolean; what?: string }) {
  if (!show) return null;
  return (
    <div className="alert-warn">
      전문가 승인 전(초안) {what}이 사용되었습니다. 운영 환경에서는 승인된 {what}만 사용해야 합니다.
    </div>
  );
}
