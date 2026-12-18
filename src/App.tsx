import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { OfflineBanner } from '@/components/OfflineBanner'
import { RouteError } from '@/components/RouteError'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { GuestOnly, RequireAuth } from '@/features/auth/guards'
import { AuthPage } from '@/pages/AuthPage'
import { LobbyPage } from '@/pages/LobbyPage'
import { LogsPage } from '@/pages/LogsPage'
import { QuizPage } from '@/pages/QuizPage'
import { RoomPage } from '@/pages/RoomPage'

const router = createBrowserRouter([
  {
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
          { path: '/rooms/:roomId', element: <RoomPage /> },
          { path: '/logs', element: <LogsPage /> },
          { path: '/quiz/:quizId', element: <QuizPage /> },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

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
