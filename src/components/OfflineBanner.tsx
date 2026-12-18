import { useSyncExternalStore } from 'react'
import { WifiOff } from 'lucide-react'

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/**
 * 인터넷이 끊기면 화면 아래에 알려준다. 방 화면은 다시 연결되면 타이머·자리 상태를 스스로 다시 맞춘다.
 * navigator.onLine은 "확실히 끊김"만 믿을 수 있어서 끊겼을 때만 보여준다.
 */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine)
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex justify-center px-4"
    >
      {!online && (
        <p className="flex items-center gap-2 rounded-lg bg-wine-950 px-4 py-2.5 text-[14px] text-white shadow-[0_4px_16px_rgb(0_0_0/0.18)]">
          <WifiOff className="size-4 shrink-0 text-wine-200" aria-hidden />
          인터넷 연결이 끊겼어요. 다시 연결될 때까지 저장되지 않아요.
        </p>
      )}
    </div>
  )
}
