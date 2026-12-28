import { useEffect } from 'react'
import { RotateCw } from 'lucide-react'
import { Link, useRouteError } from 'react-router'
import { BrandMark } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'

/**
 * 화면을 그리다 예상하지 못한 오류가 나면 라우터 기본 화면 대신 이걸 보여준다.
 * 새 버전 배포 뒤 예전 파일을 못 불러오는 경우가 많아서 새로고침을 먼저 권한다.
 */
export function RouteError() {
  const error = useRouteError()
  useEffect(() => {
    document.title = '화면 오류 | StudyRoom'
    console.error(error)
  }, [error])

  return (
    <main className="grid min-h-dvh place-items-center px-4" role="alert">
      <div className="flex max-w-[40ch] flex-col items-center text-center">
        <BrandMark className="size-10" />
        <h1 className="mt-4 text-[20px] font-bold text-ink">화면을 보여주지 못했어요</h1>
        <p className="mt-1 text-[14px] text-ink-muted">
          새로고침하면 대부분 해결돼요. 계속되면 잠시 뒤 다시 들어와 주세요.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button size="lg" className="h-10 px-4" onClick={() => window.location.reload()}>
            <RotateCw />
            새로고침
          </Button>
          <Button size="lg" variant="outline" className="h-10 px-4" asChild>
            <Link to="/" reloadDocument>
              로비로 가기
            </Link>
          </Button>
        </div>
      </div>
    </main>
  )
}
