import type { ActiveRoom } from '@multigame/contracts'
import { Check, Flag, Handshake, Trophy, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { playGameSound } from '../../../games/shared/hooks/turn-sound'
import { Button } from '../../../components/ui/Button'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import { useInventory } from '../../cosmetics/hooks/useCosmetics'
import { resolveSkinEffects } from '../../cosmetics/runtime/registry'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { XiangqiRankBadge } from '../../xiangqi/XiangqiRank'
import { useNavigate } from 'react-router-dom'
import { queryClient } from '../../../lib/query-client'

export function MatchResult({ room }: { room: ActiveRoom }) {
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState(true),
    socketId = useAppStore((state) => state.socket?.id),
    action = useRoomActions()
  const caro = room.caroState,
    chess = room.chessState,
    xiangqi = room.xiangqiState,
    pict = room.pictionaryState
  const completed = Boolean(caro?.winner || chess?.winner || xiangqi?.winner || pict?.status === 'FINISHED')
  const inventory = useInventory(), sakura = Boolean(chess && resolveSkinEffects(inventory.data?.equipped).finisher === 'sakura-moonfall')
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
    reason === 'TURN_TIMEOUT'
      ? won
        ? 'Đối thủ hết thời gian lượt đi.'
        : 'Bạn đã hết thời gian lượt đi.'
      : reason === 'TIMEOUT'
        ? 'Ván kết thúc do hết giờ.'
        : reason === 'RESIGN'
          ? 'Ván kết thúc do đầu hàng.'
          : draw
            ? 'Cùng thử sức thêm một ván nhé.'
            : won
              ? 'Một ván đấu thật đẹp. Chơi tiếp chứ?'
              : 'Ván mới, cơ hội mới. Bạn sẵn sàng chưa?'
  const allReady = room.players.every((player) => player.ready || player.isBot)
  const ratingResult = room.ratingResults?.find(result => result.socketId === socketId)
  const ready = () =>
    action.run(() => action.command('room:ready', { code: room.code, ready: !self?.ready }))
  return (
    <div
      className={`match-result ${sakura ? 'sakura-result' : ''} ${outcome} ${expanded ? 'expanded' : 'collapsed'}`}
      aria-live="polite"
    >
      {expanded && (
        <>
          <div className="result-confetti" aria-hidden="true">
            {Array.from({ length: 14 }, (_, index) => (
              <i key={index} style={{ '--particle': index } as React.CSSProperties} />
            ))}
          </div>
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
          {outcome === 'lost' && <div className="defeat-rings" aria-hidden="true"><i /><i /><i /></div>}
        </>
      )}
      <div className="result-copy">
        <span className="eyebrow">{sakura ? 'SAKURA · DẠ NGUYỆT' : 'VÁN ĐẤU KẾT THÚC'}</span>
        <h2>{sakura ? draw ? 'Nguyệt hòa · Ngang tài' : won ? 'Hoa khai · Chiến thắng' : self ? 'Hoa lạc · Hạ cờ' : title : title}</h2>
        {expanded && <p>{subtitle}</p>}
      </div>
      {ratingResult && <div className="ranked-rating-result">
        {room.game === 'XIANGQI' ? <XiangqiRankBadge rating={ratingResult.after} placementPlayed={ratingResult.placementPlayed} /> : <RankBadge rating={ratingResult.after} placementPlayed={ratingResult.placementPlayed} compact />}
        <strong>{ratingResult.before} → {ratingResult.after} Elo ({ratingResult.after - ratingResult.before >= 0 ? '+' : ''}{ratingResult.after - ratingResult.before})</strong>
      </div>}
      <div className="rematch-readiness">
        {room.players.map((player) => (
          <span key={player.socketId} className={player.ready || player.isBot ? 'ready' : ''}>
            <Check size={13} />
            {player.nickname}
          </span>
        ))}
      </div>
      <div className="result-actions">
        {self && room.matchmakingManaged ? <Button busy={action.busy} onClick={() => void action.run(async () => {
          await action.leave()
          navigate(`/games/${room.game.toLowerCase()}?mode=RANKED${room.game === 'XIANGQI' ? `&variant=${room.settings?.xiangqiVariant ?? 'OPEN'}` : ''}`)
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
        {!expanded && (
          <button className="text-link" onClick={() => setExpanded(true)}>
            Xem kết quả
          </button>
        )}
      </div>
      {self && !room.matchmakingManaged && (
        <small className="muted">
          {allReady ? 'Đang vào ván mới…' : 'Tất cả sẵn sàng → tự động bắt đầu ván mới.'}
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
