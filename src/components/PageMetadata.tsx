import { useLayoutEffect } from 'react'
import { Outlet, useLocation, useMatches } from 'react-router'

const TITLES: Record<string, string> = {
  '/': '대시보드',
  '/login': '로그인',
  '/signup': '회원가입',
  '/logs': '학습 기록',
  '/planner': '학습 계획',
  '/review': '퀴즈 복습 관리',
  '/account': '계정 관리',
  '/privacy': '개인정보 처리방침',
}

/** 개인 정보나 리소스 이름은 브라우저 제목에 넣지 않는다. */
function pageTitle(pathname: string, notFound = false): string {
  if (notFound) return '페이지를 찾을 수 없음 | StudyRoom'
  const title = TITLES[pathname]
  if (title) return `${title} | StudyRoom`
  if (/^\/rooms\/[^/]+$/.test(pathname)) return '학습 방 | StudyRoom'
  if (/^\/quiz\/[^/]+$/.test(pathname)) return 'AI 복습 퀴즈 | StudyRoom'
  return 'StudyRoom'
}

export function PageMetadata() {
  const { pathname } = useLocation()
  const matches = useMatches()
  const notFound = matches.at(-1)?.id === 'not-found'

  useLayoutEffect(() => {
    document.title = pageTitle(pathname, notFound)
  }, [pathname, notFound])

  return <Outlet />
}
