import { Navigate, Outlet, useLocation } from 'react-router'
import { BrandMark } from '@/components/layout/AppHeader'
import { useSession } from './session'

/** 로그인해야 들어갈 수 있는 화면. 로그인하지 않았으면 로그인 화면으로 보내고, 끝나면 원래 주소로 돌아온다. */
export function RequireAuth() {
  const { loading, session } = useSession()
  const location = useLocation()
  if (loading) return <SessionSplash />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** 로그인·회원가입 화면. 이미 로그인했으면 원래 가려던 곳(없으면 홈)으로 보낸다. */
export function GuestOnly() {
  const { loading, session } = useSession()
  const location = useLocation()
  if (loading) return <SessionSplash />
  if (session) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />
  }
  return <Outlet />
}

function SessionSplash() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status">
      <BrandMark className="size-10 animate-pulse" />
      <span className="sr-only">로그인 상태를 확인하는 중</span>
    </div>
  )
}
