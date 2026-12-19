import { redirect } from "next/navigation";
import { getContext } from "@/lib/auth/context";
import { ORG_STATUS_LABELS } from "@/lib/labels";
import { logoutAction, switchOrgAction } from "../(auth)/actions";

export default async function PendingPage() {
  const ctx = await getContext();
  if (ctx.role === "system_admin") redirect("/admin/organizations");
  if (ctx.role && ctx.org?.status === "approved") redirect("/");

  const status = ctx.memberships.some((m) => m.organization_id === ctx.org?.id) ? ctx.org?.status : undefined;
  // 지금 기관은 이용할 수 없지만 승인된 다른 소속 기관이 있으면 전환할 수 있게 한다
  const others = ctx.inactive ? [] : ctx.memberships.filter((m) => m.org_status === "approved" && m.organization_id !== ctx.org?.id);

  let title: string;
  let body: React.ReactNode;
  if (ctx.inactive) {
    title = "계정이 비활성화되었습니다";
    body = "시스템 관리자에게 문의하세요.";
  } else if (status === "pending") {
    title = "승인 대기 중입니다";
    body = (
      <>
        <strong>{ctx.org!.name}</strong> 가입 신청이 접수되었습니다. 시스템 관리자가 승인하면 이용할 수 있습니다.
      </>
    );
  } else if (status) {
    title = `기관 상태: ${ORG_STATUS_LABELS[status]}`;
    body = "시스템 관리자에게 문의하세요.";
  } else {
    title = "기관 배정 대기 중입니다";
    body = "가입이 완료되었습니다. 시스템 관리자가 파견 기관을 배정하면 이용할 수 있습니다.";
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card max-w-md text-center">
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="mt-3 text-sm text-slate-600">{body}</p>
        <p className="mt-2 text-xs text-slate-500">{ctx.name}{ctx.email ? ` · ${ctx.email}` : ""}</p>
        {others.length > 0 && (
          <div className="mt-6 space-y-2 border-t border-slate-100 pt-4">
            <p className="text-sm font-medium">이용할 수 있는 다른 소속 기관</p>
            {others.map((m) => (
              <form key={m.organization_id} action={switchOrgAction}>
                <input type="hidden" name="organization_id" value={m.organization_id} />
                <button className="btn-primary w-full">{m.org_name}(으)로 이동</button>
              </form>
            ))}
          </div>
        )}
        <form action={logoutAction} className="mt-6">
          <button className="btn-secondary">로그아웃</button>
        </form>
      </div>
    </main>
  );
}
