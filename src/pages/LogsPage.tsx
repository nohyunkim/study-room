import { useState } from 'react'
import { Loader2, NotebookPen, PenLine, RotateCw, Sparkles } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { useMyRooms } from '@/features/rooms/useMyRooms'
import {
  StudyLogDialog,
  type StudyLogTarget,
} from '@/features/study-logs/components/StudyLogDialog'
import { StudyLogList } from '@/features/study-logs/components/StudyLogList'
import { deleteLog, useStudyLogs, type StudyLog } from '@/features/study-logs/studyLogs'
import { useMyQuizzes, useQuizUsage } from '@/features/quiz/quizApi'
import { useGenerateQuiz } from '@/features/quiz/useGenerateQuiz'
import { useNow } from '@/lib/useNow'

/** 내 학습 기록 전체: 날짜별 목록, 쓰기·고치기·지우기 */
export function LogsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session, nickname } = useSession()
  const userId = session?.user.id
  const myRooms = useMyRooms(userId)
  const { logs, status, hasMore, loadingMore, loadMore, reload } = useStudyLogs(userId)
  const [target, setTarget] = useState<{ owner: string; value: StudyLogTarget } | null>(null)
  const linkState = location.state as { planId?: string; ownerId?: string } | null
  const linkedPlan =
    linkState &&
    linkState.ownerId === userId &&
    linkState.planId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(linkState.planId)
      ? linkState.planId
      : null
  const visibleTarget: StudyLogTarget | null =
    target && target.owner === userId
      ? target.value
      : linkedPlan
        ? { kind: 'create', planId: linkedPlan }
        : null
  const openTarget = (value: StudyLogTarget) => {
    if (userId) setTarget({ owner: userId, value })
  }
  const [deleting, setDeleting] = useState<StudyLog | null>(null)
  // "오늘·어제" 묶음이 자정을 넘기면 바뀌도록 가끔 갱신한다
  const now = useNow(60_000)
  const quizUsage = useQuizUsage(userId)
  const quizzes = useMyQuizzes(userId)
  const generator = useGenerateQuiz(quizUsage.setUsage, quizUsage.reload)
  const remaining = quizUsage.usage
    ? Math.max(0, quizUsage.usage.limit - quizUsage.usage.used)
    : null

  const writeButton = (
    <Button size="lg" className="h-10 px-4" onClick={() => openTarget({ kind: 'create' })}>
      <PenLine />
      기록 쓰기
    </Button>
  )

  return (
    <div className="min-h-dvh">
      <AppHeader
        rooms={myRooms.rooms.map((r) => ({ id: r.id, name: r.name }))}
        nickname={nickname}
        email={session?.user.email}
        onSignOut={signOut}
        onCreateRoom={() => navigate('/', { state: { openCreate: true } })}
        current="logs"
      />

      <main className="mx-auto flex max-w-[760px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <Link to="/review" className="self-start text-sm font-semibold text-wine-700 underline">
          퀴즈 오답노트와 복습 관리
        </Link>
        <Link to="/planner" className="self-start text-sm font-semibold text-wine-700 underline">
          학습 계획 보기
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
              학습 기록
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              나만 볼 수 있어요. 공부한 내용을 남겨 두고 복습에 써요.
            </p>
            {logs.length > 0 && quizUsage.status === 'ready' && remaining !== null && (
              <p className="mt-2 flex items-center gap-1.5 text-[13px] text-ink-muted">
                <Sparkles className="size-3.5 shrink-0 text-wine-600" aria-hidden />
                {remaining > 0 ? (
                  <span className="tabular">
                    기록으로 AI 복습 퀴즈를 만들 수 있어요 · 오늘{' '}
                    <span className="font-semibold text-ink">{remaining}회</span> 남음 (하루{' '}
                    {quizUsage.usage?.limit}회)
                  </span>
                ) : (
                  <span>오늘 퀴즈를 모두 만들었어요. 한국 시간 자정에 다시 채워져요.</span>
                )}
              </p>
            )}
            {logs.length > 0 && quizUsage.status === 'error' && (
              <div
                role="alert"
                className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-destructive"
              >
                <span className="tabular">
                  {quizUsage.stale && remaining !== null
                    ? `이전 기준 오늘 ${remaining}회 남음 · 최신 사용량을 확인하지 못했어요.`
                    : (quizUsage.errorMessage ?? '오늘 AI 퀴즈 남은 횟수를 확인하지 못했어요.')}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-[12px]"
                  onClick={quizUsage.reload}
                >
                  다시 확인
                </Button>
              </div>
            )}
          </div>
          {logs.length > 0 && writeButton}
        </div>

        {status === 'error' && logs.length > 0 && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-[14px] text-ink"
          >
            <span>기록을 새로 불러오지 못했어요. 이전 목록을 보여주고 있어요.</span>
            <Button variant="outline" size="sm" onClick={reload}>
              다시 시도
            </Button>
          </div>
        )}

        {status === 'loading' ? (
          <div className="flex flex-col gap-3" aria-busy>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-wine-50" />
            ))}
          </div>
        ) : status === 'error' && logs.length === 0 ? (
          <div
            className="flex flex-col items-center rounded-xl border border-line bg-surface px-5 py-12 text-center"
            role="alert"
          >
            <p className="text-[16px] font-semibold text-ink">기록을 불러오지 못했어요</p>
            <p className="mt-1 text-[14px] text-ink-muted">
              인터넷 연결을 확인하고 다시 시도해 주세요.
            </p>
            <Button variant="outline" size="lg" className="mt-4 h-10 px-4" onClick={reload}>
              <RotateCw />
              다시 불러오기
            </Button>
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-line bg-surface px-5 py-12 text-center">
            <NotebookPen className="size-8 text-wine-600" aria-hidden />
            <p className="mt-3 text-[16px] font-semibold text-ink">아직 남긴 기록이 없어요</p>
            <p className="mt-1 mb-5 max-w-[38ch] text-[14px] text-ink-muted">
              오늘 공부한 개념이나 헷갈린 부분을 적어 보세요. 방에서 집중 시간을 마친 뒤 써도
              좋아요.
            </p>
            {writeButton}
          </div>
        ) : (
          <>
            <StudyLogList
              logs={logs}
              now={now}
              onEdit={(log) => openTarget({ kind: 'edit', log })}
              onDelete={setDeleting}
              quiz={{
                byLog: quizzes.byLog,
                pendingLogId: generator.pendingLogId,
                exhausted: remaining === 0,
                onMake: (log) => void generator.run(log.id),
              }}
            />
            {hasMore && (
              <Button
                variant="outline"
                size="lg"
                className="h-10 self-center px-5"
                disabled={loadingMore}
                onClick={async () => {
                  const error = await loadMore()
                  if (error) toast.error(error)
                }}
              >
                {loadingMore && <Loader2 className="animate-spin" aria-hidden />}
                이전 기록 더 보기
              </Button>
            )}
          </>
        )}
      </main>

      <StudyLogDialog
        target={visibleTarget}
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null)
            if (linkedPlan) navigate('/logs', { replace: true, state: null })
          }
        }}
        onSaved={() => {
          toast.success(visibleTarget?.kind === 'edit' ? '기록을 고쳤어요' : '기록을 남겼어요')
          reload()
          if (linkedPlan) navigate('/logs', { replace: true, state: null })
        }}
      />
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title="이 기록을 지울까요?"
          description={`「${deleting.subject}」 기록이 지워지고 되돌릴 수 없어요.${
            quizzes.byLog[deleting.id]?.length ? ' 이 기록으로 만든 퀴즈도 함께 지워져요.' : ''
          }`}
          confirmLabel="지우기"
          destructive
          onConfirm={async () => {
            const error = await deleteLog(deleting.id)
            if (error) return error
            toast.success('기록을 지웠어요')
            reload()
            quizzes.reload()
          }}
        />
      )}
    </div>
  )
}
