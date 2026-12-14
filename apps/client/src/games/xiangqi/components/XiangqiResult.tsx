import type { ActiveRoom } from '@multigame/contracts'
import { ArrowLeft, Check, Flag, Handshake, Trophy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { queryClient } from '../../../lib/query-client'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../../features/room/hooks/useRoomActions'
import { XiangqiRankBadge } from '../../../features/xiangqi/XiangqiRank'
import { playGameSound } from '../../shared/hooks/turn-sound'
import { useXiangqiUi } from '../xiangqi-ui.store'
import { XiangqiButton } from './XiangqiUi'
import { xiangqiPlayerName } from '../../../features/xiangqi/XiangqiBotPicker'
import { Modal } from '../../../components/ui/Modal'
import { gameHubPath } from '../../../lib/game-navigation'
import { useLobbyStore } from '../../../features/lobby/stores/lobby.store'
import { RematchReadiness } from '../../../features/game/components/RematchReadiness'
import { xuResultDelta } from '../../../features/xu/components/XuBetInfo'

export function XiangqiResult({ room }: { room: ActiveRoom }) {
  return room.xiangqiState?.winner ? <XiangqiFinished room={room} /> : null
}

function XiangqiFinished({ room }: { room: ActiveRoom }) {
  const socketId = useAppStore(state => state.socket?.id), sound = useXiangqiUi(state => state.sound)
  const connected = useAppStore(state => state.connected)
  const action = useRoomActions(), state = room.xiangqiState!
  const [open, setOpen] = useState(false)
  const sounded = useRef(false)
  const self = room.players.find(player => player.socketId === socketId)
  const draw = state?.winner === 'DRAW'
  const won = state?.winner && !draw && state.players[state.winner as 'r' | 'b'].socketId === socketId
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setOpen(true), state.reason === 'CHECKMATE' && !reduced ? 1500 : 200)
    return () => clearTimeout(timer)
  }, [state.reason])
  useEffect(() => {
    if (!sounded.current && self && !draw && sound) { playGameSound(won ? 'turn' : 'lost', 'bamboo'); sounded.current = true }
  }, [self, draw, won, sound])
  useEffect(() => { if (state?.winner && room.ratingResults) void queryClient.invalidateQueries({ queryKey: ['me'] }) }, [state?.winner, room.ratingResults])
  useEffect(() => { if (state?.winner) void Promise.all(['xu-wallet', 'my-xu-ledger'].map(key => queryClient.invalidateQueries({ queryKey: [key] }))) }, [state?.winner])
  if (!state?.winner) return null
  const change = room.ratingResults?.find(row => row.socketId === socketId)
  const reason = room.finishReason ?? state.reason
  const winner = state.winner === 'DRAW' ? undefined : room.players.find(player => player.socketId === state.players[state.winner as 'r' | 'b'].socketId)
  const reasons: Record<string, string> = { RESIGN: 'Ván kết thúc do đầu hàng.', LEFT_ROOM: 'Ván kết thúc do kỳ thủ rời phòng.', TIMEOUT: 'Đã hết tổng thời gian.', TURN_TIMEOUT: 'Đã hết thời gian lượt đi.', DISCONNECT: 'Kỳ thủ mất kết nối quá thời gian cho phép.', AGREEMENT: 'Hai kỳ thủ đồng thuận hòa.', REPETITION: 'Thế cờ lặp lại ba lần.', NO_CAPTURE: '120 nước không bắt quân.', NO_CAPTURE_120: '120 nước không bắt quân.', INSUFFICIENT_MATERIAL: 'Không còn đủ quân tấn công.', INSUFFICIENT: 'Không còn đủ quân tấn công.', CHECKMATE: 'Chiếu hết.', STALEMATE: 'Không còn nước đi hợp lệ.' }
  const title = draw ? 'Một ván ngang tài!' : won ? 'Bạn thắng rồi!' : self ? 'Bạn đã thua ván này' : `${winner ? xiangqiPlayerName(winner) : state.players[state.winner as 'r' | 'b'].nickname} chiến thắng!`
  return <>
    <button type="button" className="xq-result-reopen xq-button xq-button-secondary" onClick={() => setOpen(true)}><Trophy size={16} />Xem kết quả{self && !room.matchmakingManaged ? ' · Chơi lại' : ''}</button>
    <Modal open={open} onClose={() => setOpen(false)} title={title} description={reasons[reason ?? ''] ?? 'Cảm ơn bạn đã cùng so tài.'} className={`xq-system xq-result-modal ${draw ? 'xq-result-draw' : self && !won ? 'xq-result-loss' : 'xq-result-win'}`}>
    <section className="xq-result" aria-label="Kết quả ván cờ">
    <div className="xq-result-symbol" aria-hidden="true">{draw ? <Handshake size={40} /> : self && !won ? <Flag size={40} /> : <Trophy size={40} />}<i /><i /></div>
    {change && <div className="ranked-rating-result xq-result-rating"><XiangqiRankBadge rating={change.after} placementPlayed={change.placementPlayed} /><strong>{change.before} → {change.after} Elo ({change.after >= change.before ? '+' : ''}{change.after - change.before})</strong></div>}
    {self && (room.matchmakingManaged ? <XiangqiButton busy={action.busy} disabled={!connected} onClick={() => void action.run(async () => {
      await action.leave(gameHubPath(room))
      const options = { game: 'XIANGQI' as const, mode: 'RANKED' as const, variant: state.variant }
      const result = await action.command<{ waiting: boolean }>('matchmaking:join', options)
      if (result.waiting) useLobbyStore.getState().setQueue({ ...options, since: Date.now() })
    })}>Tìm trận xếp hạng mới</XiangqiButton> : <><XiangqiButton busy={action.busy} disabled={!connected} onClick={() => void action.run(() => action.command('room:ready', { code: room.code, ready: !self.ready }))}><Check size={16} />{self.ready ? 'Đã sẵn sàng · Hủy' : 'Sẵn sàng chơi lại'}</XiangqiButton><small role="status">{self.ready ? 'Đang chờ đối thủ sẵn sàng…' : 'Tất cả sẵn sàng → tự động bắt đầu ván mới.'}</small></>)}
    {self && !room.matchmakingManaged && <RematchReadiness room={room} selfSocketId={socketId} />}
    {self && xuResultDelta(room, socketId) && <div className="result-xu-delta" role="status">{xuResultDelta(room, socketId)}</div>}
    <XiangqiButton variant="quiet" onClick={() => setOpen(false)}>Xem lại bàn cờ</XiangqiButton>
    {self && <XiangqiButton variant="quiet" busy={action.busy} disabled={!connected} onClick={() => void action.run(() => action.leave(gameHubPath(room)))}><ArrowLeft size={16} />Thoát phòng · Về sảnh cờ tướng</XiangqiButton>}
    {action.error && <p role="alert" className="field-error">{action.error}</p>}
    </section>
    </Modal>
  </>
}
