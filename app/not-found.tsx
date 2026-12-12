import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card max-w-md text-center">
        <h1 className="text-xl font-bold">페이지를 찾을 수 없습니다</h1>
        <p className="mt-2 text-sm text-slate-600">요청한 자료가 없거나 접근 권한이 없습니다.</p>
        <Link href="/" className="btn-primary mt-4">
          처음으로
        </Link>
      </div>
    </main>
  );
}
