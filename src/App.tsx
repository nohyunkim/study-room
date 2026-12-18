import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { RoomPreview } from '@/design/RoomPreview'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { GuestOnly, RequireAuth } from '@/features/auth/guards'
import { AuthPage } from '@/pages/AuthPage'
import { LobbyPage } from '@/pages/LobbyPage'
import { LogsPage } from '@/pages/LogsPage'
import { QuizPage } from '@/pages/QuizPage'
import { RoomPage } from '@/pages/RoomPage'

const router = createBrowserRouter([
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
      // 디자인 시스템 확인용 방 화면 (예시 데이터). 실제 방 화면이 생기면 없앤다.
      { path: '/preview', element: <RoomPreview /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

function App() {
  return (
    <AuthProvider>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster position="top-center" />
      </TooltipProvider>
    </AuthProvider>
  )
}

export default App
