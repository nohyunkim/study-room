import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database'
import { env } from './env'

// 앱 전체에서 이 클라이언트 하나만 쓴다. 권한은 DB의 RLS가 판단한다.
export const supabase = createClient<Database>(env.supabaseUrl, env.supabasePublishableKey)
