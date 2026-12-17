// 브라우저에 공개돼도 되는 VITE_ 환경변수만 여기서 읽는다.
// 비밀값(AI 키, service role 키)은 절대 이 파일에 추가하지 않는다.

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`환경변수 ${name}가 없습니다. .env.example을 참고해 .env를 만들어 주세요.`)
  }
  return value
}

export const env = {
  supabaseUrl: required('VITE_SUPABASE_URL', import.meta.env.VITE_SUPABASE_URL),
  supabasePublishableKey: required(
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  ),
}
