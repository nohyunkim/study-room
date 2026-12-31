export function nicknameError(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed.length < 2 || trimmed.length > 20)
    return '닉네임은 공백을 제외하고 2~20자로 정해 주세요.'
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(trimmed)) return '사용할 수 없는 문자가 포함됐어요.'
  if (!/^[\p{L}\p{N}_ .-]+$/u.test(trimmed))
    return '닉네임에는 문자, 숫자, 공백, _, -, .만 사용할 수 있어요.'
  if (/\s{2,}/u.test(trimmed)) return '공백은 한 칸만 사용해 주세요.'
  return null
}

export function passwordError(value: string): string | null {
  if (value.length < 8) return '비밀번호는 8자 이상이어야 해요.'
  if (value.length > 72) return '비밀번호는 72자 이하로 정해 주세요.'
  return null
}

export function passwordConfirmationError(password: string, confirmation: string) {
  return password === confirmation ? null : '새 비밀번호가 서로 달라요.'
}

export function emailError(value: string): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) || value.length > 254)
    return '이메일 주소를 확인해 주세요.'
  return null
}
