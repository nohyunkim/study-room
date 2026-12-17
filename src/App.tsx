import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { RoomPreview } from '@/design/RoomPreview'

// 화면 라우팅은 #5에서 붙인다. 그 전까지는 디자인 시스템 미리보기를 보여준다.
function App() {
  return (
    <TooltipProvider>
      <RoomPreview />
      <Toaster position="top-center" />
    </TooltipProvider>
  )
}

export default App
