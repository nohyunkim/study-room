// #72 본인 계정 삭제. 호출자 JWT를 Auth 서버에서 검증한 뒤 서버 측 Admin API로 삭제한다.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/cors.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405)

  const authorization = req.headers.get('Authorization') ?? ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return json({ error: 'NOT_AUTHENTICATED' }, 401)

  if (!url || !anonKey || !serviceRoleKey) {
    console.error('계정 삭제 환경변수가 설정되지 않았다')
    return json({ error: 'SERVER_ERROR' }, 500)
  }

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error: authError } = await authClient.auth.getUser(token)
  if (authError || !data.user) return json({ error: 'NOT_AUTHENTICATED' }, 401)

  const body = await req.json().catch(() => null)
  if (body?.email !== data.user.email) return json({ error: 'EMAIL_MISMATCH' }, 400)

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await admin.auth.admin.deleteUser(data.user.id)
  if (error) {
    // 동시에 들어온 동일 사용자 삭제 요청에서 첫 요청이 먼저 성공한 경우다.
    const { data: remaining, error: lookupError } = await admin.auth.admin.getUserById(data.user.id)
    if (!remaining?.user && (!lookupError || lookupError.status === 404)) {
      return json({ deleted: true, alreadyDeleted: true })
    }
    console.error('계정 삭제 실패', error.message)
    return json({ error: 'DELETE_FAILED' }, 500)
  }
  return json({ deleted: true })
})
