import { ArrowLeft, SearchX } from 'lucide-react'
import { Link } from 'react-router'
import { BrandMark } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'

/** 라우터에 없는 일반 URL. 방·퀴즈의 RLS 기반 없음/권한 오류는 각 화면에서 처리한다. */
export function NotFoundPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <div className="flex w-full max-w-[440px] flex-col items-center rounded-xl border border-line bg-surface px-6 py-10 text-center sm:px-10">
        <BrandMark className="size-10" />
        <SearchX className="mt-6 size-8 text-wine-700" aria-hidden />
        <p className="mt-3 text-[14px] font-semibold text-wine-700">404</p>
        <h1 className="mt-1 text-[24px] font-bold text-ink">페이지를 찾을 수 없어요</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
          주소를 확인해 주세요. 페이지가 옮겨졌거나 더 이상 없을 수 있어요.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button size="lg" className="min-h-11" asChild>
            <Link to="/">
              <ArrowLeft aria-hidden />
              홈으로 가기
            </Link>
          </Button>
          <Button size="lg" variant="outline" className="min-h-11" asChild>
            <Link to="/login">로그인</Link>
          </Button>
        </div>
      </div>
    </main>
  )
}
