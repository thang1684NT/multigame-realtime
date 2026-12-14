import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { skipToken, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Field, Select } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { replayChessPosition } from '../../../games/chess/hooks/useChessPosition'
import { platformApi } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { downloadFile } from '../../../utils/download'
import type { Match, MatchPage } from '../types'
import ReplayBoard from './ReplayBoard'
import './history.css'

export default function HistoryPage() {
  const account = useAppStore(state => state.account),
    sessionReady = useAppStore(state => state.sessionReady),
    [game, setGame] = useState(() => new URLSearchParams(window.location.search).get('game') === 'MEONO' ? 'MEONO' : ''),
    [mode, setMode] = useState(''),
    [selected, setSelected] = useState<Match | null>(null)
  const filtered = Boolean(game || mode)
  const matches = useInfiniteQuery({
    queryKey: ['history', account?.id, game, mode],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ page: '1', limit: '20' })
      if (game) params.set('game', game)
      if (mode) params.set('mode', mode)
      if (pageParam) params.set('before', pageParam)
      return platformApi<MatchPage>('/matches?' + params, undefined, 'GET', signal)
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: sessionReady
  })
  const items = matches.data?.pages.flatMap((page) => page.items) ?? []
  const replay = useQuery({
    queryKey: ['replay', account?.id, selected?.id],
    queryFn: selected
      ? ({ signal }) => platformApi<Match>('/matches/' + selected.id, undefined, 'GET', signal)
      : skipToken,
    enabled: sessionReady && Boolean(selected),
    staleTime: Infinity,
    gcTime: 0
  })
  return (
    <>
      <PageHeading
        eyebrow="NHỮNG VÁN ĐÁNG NHỚ"
        title="Lịch sử trận"
        description="Mỗi ván là một câu chuyện. Xem lại nước đi của bạn."
      />
      <section className="surface history-list">
        <div className="history-filters" role="group" aria-label="Lọc lịch sử trận">
          <Field id="history-game" label="Trò chơi">
            <Select id="history-game" value={game} onChange={(event) => setGame(event.target.value)}>
              <option value="">Tất cả trò chơi</option>
              {Object.entries(GAME_META).map(([key, meta]) => (
                <option key={key} value={key}>{meta.name}</option>
              ))}
            </Select>
          </Field>
          <Field id="history-mode" label="Chế độ">
            <Select id="history-mode" value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="">Tất cả chế độ</option>
              <option value="CASUAL">Đấu thường</option>
              <option value="RANKED">Xếp hạng</option>
            </Select>
          </Field>
          <Button
            variant="ghost"
            disabled={!filtered}
            onClick={() => {
              setGame('')
              setMode('')
            }}
          >
            Xóa bộ lọc
          </Button>
        </div>
        {matches.isPending && <Loading />}
        {matches.isSuccess && !items.length && (
          <EmptyState
            title={filtered ? 'Không có trận phù hợp' : 'Ván đầu tiên đang chờ'}
            description={filtered ? 'Thử đổi trò chơi hoặc chế độ.' : 'Chơi một trận để lưu lại tại đây.'}
          />
        )}
        {items.map((match) => (
          <article className="history-row" key={match.id}>
            <span className={`room-game-icon ${match.game.toLowerCase()}`} aria-hidden="true">
              {match.game === 'CHESS' ? '♞' : match.game === 'XIANGQI' ? '帥' : match.game === 'CARO' ? '×' : match.game === 'UNO' ? 'M' : match.game === 'MEONO' ? '🐾' : '✎'}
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
              onClick={() => setSelected(match)}
            >
              <Play size={16} />
              Xem lại
            </Button>
          </article>
        ))}
        {matches.error ? (
          <ErrorState
            message={matches.error.message}
            retry={() => void (matches.isFetchNextPageError ? matches.fetchNextPage() : matches.refetch())}
          />
        ) : matches.hasNextPage && (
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
        open={Boolean(selected)}
        title={selected ? 'Xem lại ' + GAME_META[selected.game].name : 'Replay'}
        description={selected?.participants.map((player) => player.nickname).join(' / ')}
        className="history-replay"
        wide
        onClose={() => setSelected(null)}
      >
        {replay.isPending ? (
          <Loading label="Đang tải ván đấu…" />
        ) : replay.isError ? (
          <ErrorState message={replay.error.message} retry={() => void replay.refetch()} />
        ) : (
          <ReplayViewer key={replay.data.id} replay={replay.data} />
        )}
      </Modal>
    </>
  )
}

function replayLength({ game, actions, finalState }: Match) {
  if (!finalState || game === 'PICTIONARY') return 0
  if (game === 'CHESS') {
    if (finalState.moves) return finalState.moves.length
    return finalState.pgn ? replayChessPosition({ pgn: finalState.pgn }).history().length : 0
  }
  return actions?.length ?? 0
}

function ReplayViewer({ replay }: { replay: Match }) {
  const [step, setStep] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [playing, setPlaying] = useState(false)
  const total = useMemo(() => replayLength(replay), [replay])
  const state = replay.finalState
  const pgn = state?.pgn

  useEffect(() => {
    if (!playing || step >= total) return
    const timer = window.setTimeout(() => {
      setStep(step + 1)
      if (step + 1 === total) setPlaying(false)
    }, 1000 / speed)
    return () => window.clearTimeout(timer)
  }, [playing, speed, step, total])

  function seek(next: number) {
    setPlaying(false)
    setStep(next)
  }

  return (
    <div className="replay-content">
      {state && (
        <ReplayBoard
          game={replay.game}
          state={state}
          actions={replay.actions ?? []}
          step={step}
          participants={replay.participants}
        />
      )}
      {total > 0 ? (
        <div className="history-playback" role="group" aria-label="Điều khiển xem lại">
          <div className="history-timeline">
            <label htmlFor="replay-step">Nước {step}/{total}</label>
            <input
              id="replay-step"
              type="range"
              min={0}
              max={total}
              value={step}
              onChange={(event) => seek(Number(event.target.value))}
            />
          </div>
          <div className="history-transport">
            <Button variant="secondary" disabled={!step} onClick={() => seek(0)} aria-label="Về đầu ván">
              <SkipBack size={18} />
            </Button>
            <Button variant="secondary" disabled={!step} onClick={() => seek(step - 1)} aria-label="Nước trước">
              <ChevronLeft size={18} />
            </Button>
            <Button
              aria-label={playing ? 'Tạm dừng' : step === total ? 'Phát lại từ đầu' : 'Phát'}
              onClick={() => {
                if (step === total) setStep(0)
                setPlaying(!playing)
              }}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </Button>
            <Button variant="secondary" disabled={step === total} onClick={() => seek(step + 1)} aria-label="Nước tiếp theo">
              <ChevronRight size={18} />
            </Button>
            <Button variant="secondary" disabled={step === total} onClick={() => seek(total)} aria-label="Đến cuối ván">
              <SkipForward size={18} />
            </Button>
          </div>
          <div className="history-speed">
            <label htmlFor="replay-speed">Tốc độ phát</label>
            <select id="replay-speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              {[0.5, 1, 1.5, 2].map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </div>
        </div>
      ) : (
        <p className="hint">
          {state && replay.game === 'PICTIONARY'
            ? 'Replay cơ bản: canvas và kết quả vòng cuối.'
            : 'Không có nước đi để phát lại.'}
        </p>
      )}
      {state?.scores && (
        <div className="replay-scores">
          {Object.entries(state.scores).map(([id, row]) => (
            <span key={id}>
              {row.nickname}: <strong>{row.score}</strong>
            </span>
          ))}
        </div>
      )}
      <div className="editor-actions">
        {pgn && (
          <Button variant="secondary" onClick={() => downloadFile('match.pgn', pgn, 'text/plain')}>
            <Download size={17} />
            Tải PGN
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => downloadFile('replay.json', JSON.stringify(replay, null, 2), 'application/json')}
        >
          Tải replay JSON
        </Button>
      </div>
    </div>
  )
}
