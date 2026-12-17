import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'

/** 로그아웃. 세션이 사라지면 RequireAuth가 로그인 화면으로 보낸다. */
export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) toast.error('로그아웃하지 못했어요. 다시 시도해 주세요.')
  else toast.success('로그아웃했어요')
}
