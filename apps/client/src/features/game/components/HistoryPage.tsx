import { useInfiniteQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Play } from 'lucide-react'
import { useState } from 'react'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { downloadFile } from '../../../utils/download'
import type { Match, MatchPage } from '../types'
import ReplayBoard from './ReplayBoard'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
export default function HistoryPage() {
  const { account, sessionReady } = useAppStore(),
    [replay, setReplay] = useState<Match | null>(null),
    [step, setStep] = useState(0),
    action = useAction()
  const matches = useInfiniteQuery({
    queryKey: ['history', account?.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      platformApi<MatchPage>(
        '/matches?page=1&limit=20' + (pageParam ? '&before=' + pageParam : ''),
        undefined,
        'GET',
        signal
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: sessionReady
  })
  return (
    <>
      <PageHeading
        eyebrow="NHỮNG VÁN ĐÁNG NHỚ"
        title="Lịch sử trận"
        description="Mỗi ván là một câu chuyện. Xem lại nước đi của bạn."
      />
      <section className="surface history-list">
        {matches.isLoading ? (
          <Loading />
        ) : matches.error ? (
          <ErrorState message={matches.error.message} retry={() => void matches.refetch()} />
        ) : !matches.data?.pages[0]?.items.length ? (
          <EmptyState
            title="Ván đầu tiên đang chờ"
            description="Chơi một trận để lưu lại tại đây."
          />
        ) : (
          matches.data.pages
            .flatMap((page) => page.items)
            .map((match) => (
              <article className="history-row" key={match.id}>
                <span className={`room-game-icon ${match.game.toLowerCase()}`}>
                  {match.game === 'CHESS' ? '♞' : match.game === 'XIANGQI' ? '帥' : match.game === 'CARO' ? '×' : '✎'}
                </span>
                <div>
                  <h2>
                    {GAME_META[match.game].name}
                    {match.game === 'XIANGQI' && ` · ${XIANGQI_VARIANTS[match.xiangqiVariant ?? 'OPEN'].label}`}
                    <span className="tag">{match.mode}</span>
                  </h2>
                  <p>{match.participants.map((player) => player.nickname).join(' / ')}</p>
                  <small>{new Date(match.endedAt).toLocaleString('vi-VN')}</small>
                </div>
                <span className={`match-outcome ${match.status === 'ABORTED' ? 'aborted' : ''}`}>
                  {match.status === 'ABORTED'
                    ? 'Ván đã hủy · Không tính Elo'
                    : match.result.draw
                      ? 'Hòa'
                      : 'Người thắng: ' +
                        match.participants
                          .filter((player) => match.result.winners.includes(player.socketId))
                          .map((player) => player.nickname)
                          .join(', ')}
                </span>
                <Button
                  variant="secondary"
                  disabled={match.status === 'ABORTED'}
                  busy={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      setReplay(await platformApi<Match>('/matches/' + match.id))
                      setStep(0)
                    })
                  }
                >
                  <Play size={16} />
                  Xem lại
                </Button>
              </article>
            ))
        )}
        {matches.hasNextPage && (
          <Button
            variant="secondary"
            className="load-more"
            busy={matches.isFetchingNextPage}
            onClick={() => void matches.fetchNextPage()}
          >
            Tải trận cũ hơn
          </Button>
        )}
      </section>
      <Modal
        open={Boolean(replay)}
        title={replay ? 'Xem lại ' + GAME_META[replay.game].name : 'Replay'}
        wide
        onClose={() => setReplay(null)}
      >
        {replay && (
          <div className="replay-content">
            {replay.finalState && (
              <ReplayBoard
                game={replay.game}
                state={replay.finalState}
                actions={replay.actions ?? []}
                step={step}
                participants={replay.participants}
              />
            )}
            <div className="replay-toolbar">
              <Button
                variant="secondary"
                disabled={step === 0}
                onClick={() => setStep((value) => value - 1)}
                aria-label="Nước trước"
              >
                <ChevronLeft size={18} />
              </Button>
              <label htmlFor="replay-step">
                Nước {step}/{replay.actions?.length ?? 0}
              </label>
              <input
                id="replay-step"
                type="range"
                min={0}
                max={replay.actions?.length ?? 0}
                value={step}
                onChange={(event) => setStep(Number(event.target.value))}
              />
              <Button
                variant="secondary"
                disabled={step === (replay.actions?.length ?? 0)}
                onClick={() => setStep((value) => value + 1)}
                aria-label="Nước tiếp theo"
              >
                <ChevronRight size={18} />
              </Button>
            </div>
            {replay.game === 'PICTIONARY' && (
              <p className="hint">Replay cơ bản: canvas và kết quả vòng cuối.</p>
            )}
            {replay.finalState?.scores && (
              <div className="replay-scores">
                {Object.values(replay.finalState.scores).map((row) => (
                  <span key={row.nickname}>
                    {row.nickname}: <strong>{row.score}</strong>
                  </span>
                ))}
              </div>
            )}
            <div className="editor-actions">
              {replay.finalState?.pgn && (
                <Button
                  variant="secondary"
                  onClick={() => downloadFile('match.pgn', replay.finalState!.pgn!, 'text/plain')}
                >
                  <Download size={17} />
                  Tải PGN
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() =>
                  downloadFile('replay.json', JSON.stringify(replay, null, 2), 'application/json')
                }
              >
                Tải replay JSON
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
