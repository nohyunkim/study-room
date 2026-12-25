import { Link } from 'react-router'
import { BrandMark } from '@/components/layout/AppHeader'

export function PrivacyPage() {
  return (
    <div className="min-h-dvh">
      <header className="bg-wine-700 px-4 py-4 text-white">
        <Link to="/" className="mx-auto flex max-w-[720px] items-center gap-2 font-bold">
          <BrandMark />
          StudyRoom
        </Link>
      </header>
      <main className="mx-auto max-w-[720px] space-y-6 px-4 py-8 text-[14px] leading-relaxed text-ink sm:px-8">
        <div>
          <h1 className="text-[28px] font-bold">개인정보 처리 안내</h1>
          <p className="mt-2 text-ink-muted">
            이 문서는 개발 단계의 안내 초안입니다. 운영 정보 확인 후 정식 처리방침을 공개할
            예정입니다.
          </p>
        </div>
        <section>
          <h2 className="text-[18px] font-semibold">서비스에서 사용하는 정보</h2>
          <p>
            이메일과 비밀번호는 계정 인증에 사용합니다. 닉네임은 같은 방 멤버에게 보입니다. 학습
            기록과 퀴즈는 본인만 볼 수 있습니다. 방 채팅은 현재 방 멤버가 볼 수 있으며, 메시지를
            보낼 당시의 닉네임도 함께 저장합니다.
          </p>
        </section>
        <section>
          <h2 className="text-[18px] font-semibold">AI 퀴즈</h2>
          <p>
            퀴즈를 생성할 때 선택한 학습 기록의 과목과 내용을 설정된 AI 제공사에 전달합니다. AI
            제공사, 국외 이전 여부, 처리 조건은 운영 전에 확인하여 정식 처리방침에 반영할
            예정입니다.
          </p>
        </section>
        <section>
          <h2 className="text-[18px] font-semibold">계정 삭제</h2>
          <p>
            로그인 후{' '}
            <Link to="/account" className="text-wine-700 underline">
              내 계정
            </Link>
            에서 탈퇴할 수 있습니다. 탈퇴 시 계정, 프로필, 학습 기록, 퀴즈, AI 사용량과 작성한 채팅
            메시지가 삭제됩니다. 방장인 방은 남은 참여자에게 이전되며, 남은 참여자가 없는 방은
            비활성 상태로 보존됩니다.
          </p>
        </section>
        <p className="text-ink-muted">
          운영자 연락처, 보존 기간, 외부 처리 관계 등 확정되지 않은 항목은 검토 중입니다.
        </p>
      </main>
    </div>
  )
}
