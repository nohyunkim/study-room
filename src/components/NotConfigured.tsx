import { BrandMark } from '@/components/layout/AppHeader'

/**
 * 서버 주소(VITE_SUPABASE_*)가 빌드에 들어가지 않았을 때 보여주는 화면.
 * 배포는 됐지만 클라우드 Supabase 연결 전인 동안 빈 화면 대신 이걸 띄운다.
 */
export function NotConfigured() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="flex max-w-[40ch] flex-col items-center text-center">
        <BrandMark className="size-12" />
        <h1 className="mt-4 text-[22px] font-bold text-ink">StudyRoom을 준비하고 있어요</h1>
        <p className="mt-1 text-[15px] text-ink-muted">
          서버 연결을 마무리하는 중이에요. 준비가 끝나면 이 주소에서 바로 쓸 수 있어요.
        </p>
        {import.meta.env.DEV && (
          <p className="mt-4 rounded-lg bg-wine-50 px-3 py-2 text-[13px] text-ink">
            개발 중이라면 .env.example을 참고해 .env에 VITE_SUPABASE_URL과
            VITE_SUPABASE_PUBLISHABLE_KEY를 넣어 주세요.
          </p>
        )}
      </div>
    </main>
  )
}
