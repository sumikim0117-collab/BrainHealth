import { InstallAppButton } from "@/components/pwa";
import { isDemoMode, isLocalMode, isSupabaseConfigured } from "@/lib/env";
import { LOCAL_ACCOUNTS, localDemoPassword } from "@/lib/local/store";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const local = isLocalMode();
  const demo = local && isDemoMode();
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="text-sm font-semibold tracking-wide text-brand-700">BRAIN HEALTH</p>
          <h1 className="mt-1 text-2xl font-bold">기관용 건강관리 플랫폼</h1>
        </div>
        {local && (
          <div className="alert-warn mb-4 text-sm">
            {demo ? (
              <>
                <p className="font-semibold">데모 모드 (화면 확인용)</p>
                <p className="mt-1">
                  가상 회원 데이터로 동작합니다. 입력한 내용은 임시로만 남고 수시로 초기화됩니다. <b>실제 회원 정보를 입력하지 마세요.</b> 데모 계정:
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold">로컬 모드 (DB 미연동, 임시)</p>
                <p className="mt-1">데이터는 이 PC의 <code>.local-data</code> 폴더에만 저장됩니다. 데모 계정:</p>
              </>
            )}
            <ul className="mt-1 list-disc pl-5">
              {LOCAL_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  {a.role}: <code>{a.email}</code>
                </li>
              ))}
            </ul>
            <p className="mt-1">
              비밀번호: <code>{localDemoPassword()}</code>
            </p>
          </div>
        )}
        {!local && !isSupabaseConfigured() && (
          <div className="alert-warn mb-4">
            Supabase 접속 정보가 설정되지 않았습니다. <code>.env.local</code>에 <code>NEXT_PUBLIC_SUPABASE_URL</code>과{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>를 넣고 다시 시작하세요. DB 없이 실행하려면 <code>LOCAL_MODE=true</code>를 넣으세요.
          </div>
        )}
        {children}
        <InstallAppButton variant="card" className="mt-4" />
      </div>
    </main>
  );
}
