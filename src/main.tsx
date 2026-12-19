import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { NotConfigured } from '@/components/NotConfigured'

const root = createRoot(document.getElementById('root')!)

// 서버 주소가 빌드에 없으면 앱(Supabase 클라이언트)을 불러오지 않고 준비 중 화면을 보여준다.
if (import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) {
  void import('./App.tsx').then(({ default: App }) =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
} else {
  root.render(<NotConfigured />)
}
