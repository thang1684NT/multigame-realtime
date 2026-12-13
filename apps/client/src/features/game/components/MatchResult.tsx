import type { ActiveRoom } from '@multigame/contracts'
import { ArrowLeft, Check, Flag, Handshake, Trophy, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { playGameSound } from '../../../games/shared/hooks/turn-sound'
import { Button } from '../../../components/ui/Button'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import { useViewLoadout } from '../../cosmetics/hooks/useCosmetics'
import { resolveSkinEffects } from '../../cosmetics/runtime/registry'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { gameHubPath } from '../../../lib/game-navigation'
import { XiangqiRankBadge } from '../../xiangqi/XiangqiRank'
import { queryClient } from '../../../lib/query-client'
import { useBoardView } from '../../room/context/BoardViewContext'
import { useLobbyStore } from '../../lobby/stores/lobby.store'
import { RematchReadiness } from './RematchReadiness'
import { xuResultDelta } from '../../xu/components/XuBetInfo'

export function MatchResult({ room }: { room: ActiveRoom }) {
  const [expanded, setExpanded] = useState(true),
    socketId = useAppStore((state) => state.socket?.id),
    action = useRoomActions()
  const caro = room.caroState,
    chess = room.chessState,
    xiangqi = room.xiangqiState,
    pict = room.pictionaryState
  const completed = Boolean(caro?.winner || chess?.winner || xiangqi?.winner || pict?.status === 'FINISHED')
  const loadout = useViewLoadout(), view = useBoardView(), sakura = Boolean(chess && resolveSkinEffects(loadout).finisher === 'sakura-moonfall')
  const [finisherPlaying, setFinisherPlaying] = useState(false)
  const previousWinner = useRef(chess?.winner)
  useEffect(() => {
    const old = previousWinner.current
    previousWinner.current = chess?.winner
    if (sakura && chess?.winner && chess.winner !== 'DRAW' && !old) setFinisherPlaying(true)
    if (!chess?.winner) setFinisherPlaying(false)
  }, [sakura, chess?.winner])
  useEffect(() => {
    if (!finisherPlaying) return
    const timer = window.setTimeout(() => setFinisherPlaying(false), 3000)
    return () => clearTimeout(timer)
  }, [finisherPlaying])
  const previousCompleted = useRef(completed)
  useEffect(() => {
    if (completed && room.ratingResults) void queryClient.invalidateQueries({ queryKey: ['me'] })
    if (completed) void Promise.all(['xu-wallet', 'my-xu-ledger'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
  }, [completed, room.ratingResults])
  useEffect(() => setExpanded(true), [room.matchId, completed])
  useEffect(() => {
    const state = caro ?? chess ?? xiangqi
    if (completed && !previousCompleted.current && state?.winner && state.winner !== 'DRAW' &&
        room.players.some(player => player.socketId === socketId) &&
        (state.players as Record<string, { socketId: string }>)[state.winner].socketId !== socketId)
      playGameSound('lost')
    previousCompleted.current = completed
  }, [completed, caro, chess, xiangqi, room.players, socketId])
  if (!completed || finisherPlaying) return null
  const self = room.players.find((player) => player.socketId === socketId)
  const state = caro ?? chess ?? xiangqi,
    winner =
      state?.winner && state.winner !== 'DRAW'
        ? (state.players as Record<string, { socketId: string; nickname: string }>)[state.winner]
        : null
  const topScore = pict ? Math.max(...Object.values(pict.scores).map((score) => score.score)) : 0
  const topPlayers = pict
    ? Object.entries(pict.scores).filter(([, score]) => score.score === topScore)
    : []
  const draw =
    state?.winner === 'DRAW' ||
    Boolean(pict && topPlayers.length === Object.keys(pict.scores).length)
  const won =
    winner?.socketId === socketId || Boolean(pict && topPlayers.some(([id]) => id === socketId))
  const outcome = draw ? 'draw' : won ? 'won' : self ? 'lost' : 'spectator'
  const title = draw
    ? 'Một ván ngang tài!'
    : won
      ? 'Bạn thắng rồi!'
      : self
        ? 'Bạn đã thua ván này'
        : `${winner?.nickname ?? topPlayers[0]?.[1].nickname ?? 'Người chơi'} chiến thắng!`
  const reason = room.finishReason ?? chess?.reason ?? xiangqi?.reason
  const subtitle =
    reason === 'TURN_TIMEOUT' || reason === 'TIMEOUT'
        ? 'Hết thời gian'
        : reason === 'RESIGN'
          ? 'Đầu hàng'
          : reason === 'CHECKMATE' ? 'Chiếu hết' : room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Chơi vui'
  const allReady = room.players.every((player) => player.ready || player.isBot)
  const ratingResult = room.ratingResults?.find(result => result.socketId === (self ? socketId : view))
  const ready = () =>
    action.run(() => action.command('room:ready', { code: room.code, ready: !self?.ready }))
  return (
    <div
      className={`match-result result-modern ${sakura ? 'sakura-result' : ''} ${outcome} ${expanded ? 'expanded' : 'collapsed'}`}
      role="region"
      aria-label="Kết quả ván đấu"
      aria-live="polite"
    >
      {expanded && (
        <>
          <button
            type="button"
            className="icon-button result-close"
            aria-label="Thu gọn kết quả"
            onClick={() => setExpanded(false)}
          >
            <X size={18} />
          </button>
          <div className="result-medal">
            {draw ? <Handshake size={32} /> : outcome === 'lost' ? <Flag size={36} /> : <Trophy size={36} />}
          </div>
        </>
      )}
      <div className="result-copy">
        <h2>{sakura ? draw ? 'Nguyệt hòa · Ngang tài' : won ? 'Hoa khai · Chiến thắng' : self ? 'Hoa lạc · Hạ cờ' : title : title}</h2>
        {expanded && <p>{subtitle}</p>}
      </div>
      {expanded && ratingResult && <div className="result-rating">
        {room.game === 'CHESS' && <RankBadge rating={ratingResult.after} placementPlayed={ratingResult.placementPlayed} compact />}
        {room.game === 'XIANGQI' && <XiangqiRankBadge rating={ratingResult.after} placementPlayed={ratingResult.placementPlayed} />}
        <div><span>Elo</span><strong>{ratingResult.after}</strong><small>{ratingResult.before} → {ratingResult.after}</small></div>
        <b className={ratingResult.after >= ratingResult.before ? 'positive' : 'negative'}>{ratingResult.after - ratingResult.before >= 0 ? '+' : ''}{ratingResult.after - ratingResult.before}</b>
      </div>}
      {expanded && self && xuResultDelta(room, socketId) && <div className="result-xu-delta" role="status">{xuResultDelta(room, socketId)}</div>}
      {expanded && self && !room.matchmakingManaged && <RematchReadiness room={room} selfSocketId={socketId} />}
      <div className="result-actions">
        {self && room.matchmakingManaged ? <Button busy={action.busy} onClick={() => void action.run(async () => {
          await action.leave(gameHubPath(room))
          const options = { game: room.game, mode: 'RANKED' as const, pool: room.settings?.chessPool, ...(room.game === 'XIANGQI' ? { variant: room.settings?.xiangqiVariant ?? 'OPEN' } : {}) }
          const result = await action.command<{ waiting: boolean }>('matchmaking:join', options)
          if (result.waiting) useLobbyStore.getState().setQueue({ ...options, since: Date.now() })
        })}>Tìm trận xếp hạng mới</Button> : self && (
          <Button
            variant={self.ready ? 'secondary' : 'primary'}
            busy={action.busy}
            onClick={() => void ready()}
          >
            <Check size={16} />
            {self.ready ? 'Đã sẵn sàng · Hủy' : 'Sẵn sàng chơi lại'}
          </Button>
        )}
        {expanded && <Button variant="secondary" busy={action.busy} onClick={() => void action.run(() => action.leave(gameHubPath(room)))}><ArrowLeft size={16} />Về sảnh</Button>}
        {!expanded && (
          <button className="text-link" onClick={() => setExpanded(true)}>
            Xem kết quả
          </button>
        )}
      </div>
      {self && !room.matchmakingManaged && (
        <small className="muted">
          {allReady ? 'Đang vào ván mới…' : 'Chờ đối thủ sẵn sàng'}
        </small>
      )}
      {action.error && (
        <p role="alert" className="field-error">
          {action.error}
        </p>
      )}
    </div>
  )
}
