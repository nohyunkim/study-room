import { createBrowserRouter, RouterProvider, useNavigation } from 'react-router'
import { OfflineBanner } from '@/components/OfflineBanner'
import { PageMetadata } from '@/components/PageMetadata'
import { RouteError } from '@/components/RouteError'
import { BrandMark } from '@/components/layout/AppHeader'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { GuestOnly, RequireAuth } from '@/features/auth/guards'
import { AuthPage } from '@/pages/AuthPage'
import { AccountPage } from '@/pages/AccountPage'
import { LobbyPage } from '@/pages/LobbyPage'
import { LogsPage } from '@/pages/LogsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { PrivacyPage } from '@/pages/PrivacyPage'
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage'
import { ResetPasswordPage } from '@/pages/ResetPasswordPage'

const router = createBrowserRouter([
  {
    element: <RouteFrame />,
    HydrateFallback: RouteLoading,
    errorElement: <RouteError />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <AuthPage mode="login" /> },
          { path: '/signup', element: <AuthPage mode="signup" /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: '/', element: <LobbyPage /> },
          {
            path: '/rooms/:roomId',
            lazy: async () => {
              const { RoomPage } = await import('@/pages/RoomPage')
              return { Component: RoomPage }
            },
          },
          { path: '/logs', element: <LogsPage /> },
          {
            path: '/planner',
            lazy: async () => {
              const { PlannerPage } = await import('@/pages/PlannerPage')
              return { Component: PlannerPage }
            },
          },
          {
            path: '/review',
            lazy: async () => {
              const { ReviewPage } = await import('@/pages/ReviewPage')
              return { Component: ReviewPage }
            },
          },
          {
            path: '/analytics',
            lazy: async () => {
              const { AnalyticsPage } = await import('@/pages/AnalyticsPage')
              return { Component: AnalyticsPage }
            },
          },
          {
            path: '/quiz/:quizId',
            lazy: async () => {
              const { QuizPage } = await import('@/pages/QuizPage')
              return { Component: QuizPage }
            },
          },
          { path: '/account', element: <AccountPage /> },
        ],
      },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { id: 'not-found', path: '*', element: <NotFoundPage /> },
    ],
  },
])

function RouteLoading() {
  return (
    <main className="grid min-h-dvh place-items-center" role="status">
      <div className="flex flex-col items-center gap-3 text-ink-muted">
        <BrandMark className="size-10 animate-pulse" />
        <span className="text-sm">화면을 불러오는 중...</span>
      </div>
    </main>
  )
}

function RouteFrame() {
  const navigation = useNavigation()
  return (
    <>
      <PageMetadata />
      {navigation.state !== 'idle' && (
        <div
          className="fixed right-4 bottom-4 rounded-lg bg-surface px-4 py-2 text-sm text-ink-muted shadow-sm"
          role="status"
        >
          화면을 불러오는 중...
        </div>
      )}
    </>
  )
}

function App() {
  return (
    <AuthProvider>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster position="top-center" />
        <OfflineBanner />
      </TooltipProvider>
    </AuthProvider>
  )
}

export default App
