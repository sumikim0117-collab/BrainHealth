import { redirect } from "next/navigation";
import { getContext } from "@/lib/auth/context";
import { ORG_STATUS_LABELS } from "@/lib/labels";
import { logoutAction } from "../(auth)/actions";

export default async function PendingPage() {
  const ctx = await getContext();
  if (ctx.role === "system_admin") redirect("/admin/organizations");
  if (ctx.role && ctx.org?.status === "approved") redirect("/");

  const status = ctx.org?.status;
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card max-w-md text-center">
        <h1 className="text-xl font-bold">
          {status === "pending" ? "승인 대기 중입니다" : status ? `기관 상태: ${ORG_STATUS_LABELS[status]}` : "계정 정보가 없습니다"}
        </h1>
        <p className="mt-3 text-sm text-slate-600">
          {status === "pending" && (
            <>
              <strong>{ctx.org!.name}</strong> 가입 신청이 접수되었습니다. 시스템 관리자가 승인하면 이용할 수 있습니다.
            </>
          )}
          {(status === "rejected" || status === "suspended") && "시스템 관리자에게 문의하세요."}
          {!status && "소속 기관이 연결되지 않았거나 계정이 비활성화되었습니다. 기관 관리자에게 문의하세요."}
          {status === "approved" && !ctx.role && "계정이 비활성화되었습니다. 기관 관리자에게 문의하세요."}
        </p>
        <form action={logoutAction} className="mt-6">
          <button className="btn-secondary">로그아웃</button>
        </form>
      </div>
    </main>
  );
}
