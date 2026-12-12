import type { ActiveRoom } from '@multigame/contracts'
import { BookOpen, Eye, ShieldAlert, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../../features/room/hooks/useRoomActions'
import { useDialog } from '../../../components/ui/DialogProvider'
import RoomChat from '../../../features/chat/components/RoomChat'
import { platformApi } from '../../../services/api'
import { XIANGQI_PIECE_NAMES, XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { useXiangqiUi } from '../xiangqi-ui.store'
import { XiangqiButton, XiangqiIcon, XiangqiPanel } from './XiangqiUi'
import { xiangqiPlayerName } from '../../../features/xiangqi/XiangqiBotPicker'
import { XiangqiPiece } from '../XiangqiPiece'

const tabs = [{ key: 'moves', label: 'Nước đi' }, { key: 'chat', label: 'Trò chuyện' }, { key: 'people', label: 'Người xem' }] as const
type Tab = typeof tabs[number]['key']

export function XiangqiSidebar({ room }: { room: ActiveRoom }) {
  const { socket, connected } = useAppStore(), action = useRoomActions(), dialog = useDialog()
  const { sound, toggleSound, flip } = useXiangqiUi()
  const [tab, setTab] = useState<Tab>('moves'), [notice, setNotice] = useState('')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const movesPanel = useRef<HTMLElement>(null)
  const chatCount = room.messages.filter(message => message.senderSocketId !== 'system').length
  const [seenChat, setSeenChat] = useState(chatCount)
  const state = room.xiangqiState, mine = room.players.some(player => player.socketId === socket?.id)
  const playing = Boolean(mine && state && !state.winner), variant = state?.variant ?? room.settings?.xiangqiVariant ?? 'OPEN'
  const moves = state?.moves ?? []
  const score = room.matchScore?.game === room.game ? room.matchScore : null
  const scorePlayers = score?.players ?? room.players.map(player => ({ ...player, wins: 0 }))
  const playerName = (socketId: string, fallback: string) => {
    const player = room.players.find(member => member.socketId === socketId)
    return player ? xiangqiPlayerName(player) : fallback
  }
  useEffect(() => { if (tab === 'moves' && movesPanel.current) movesPanel.current.scrollTop = movesPanel.current.scrollHeight }, [tab, moves.length])
  useEffect(() => { if (tab === 'chat') setSeenChat(chatCount) }, [tab, chatCount])
  const navigateTab = (event: KeyboardEvent, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    setTab(tabs[next].key); tabRefs.current[next]?.focus()
  }
  return <aside className="xq-sidebar" aria-label="Thông tin kỳ cuộc">
    <XiangqiPanel title={state ? 'Tỉ số trận đấu' : 'Kỳ cuộc'} icon={<img src="/artwork/xiangqi/piece-medallion.svg" width="22" height="22" alt="" />} className="xq-match-info">
      {state && scorePlayers.length === 2 && <div className="xq-series-score" aria-label="Bảng tỉ số trận đấu"><div><span title={playerName(scorePlayers[0].socketId, scorePlayers[0].nickname)}>{playerName(scorePlayers[0].socketId, scorePlayers[0].nickname)}</span><strong>{scorePlayers[0].wins}</strong><b>:</b><strong>{scorePlayers[1].wins}</strong><span title={playerName(scorePlayers[1].socketId, scorePlayers[1].nickname)}>{playerName(scorePlayers[1].socketId, scorePlayers[1].nickname)}</span></div><small>{score?.completed ?? 0} ván đã đấu · {score?.draws ?? 0} ván hòa</small></div>}
      <div className="xq-match-tags"><span>{XIANGQI_VARIANTS[variant].label}</span><span>{room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Giao lưu'}</span><span className="xq-live"><i />{state?.winner ? 'Đã kết thúc' : state ? 'Đang thi đấu' : 'Chờ khai cuộc'}</span></div>
      <dl><div><dt>Thời gian</dt><dd>{(room.settings?.timeSeconds ?? 1200) < 0 ? 'Không giới hạn' : `${Math.round((room.settings?.timeSeconds ?? 1200) / 60)} phút`} + {room.settings?.increment ?? 0}</dd></div><div><dt>Mỗi nước</dt><dd>{state?.turnSeconds ?? room.settings?.turnSeconds ?? 60} giây</dd></div></dl>
      {state?.check && !state.winner && <p className="xq-callout" role="alert"><ShieldAlert size={16} />Chiếu tướng · Cần bảo vệ tướng</p>}
      {variant === 'HIDDEN' && <details className="xq-privacy-note"><summary>Luật cờ úp & thông tin riêng</summary><p>Quân úp đi nước đầu theo vị trí ban đầu rồi lật. Chỉ người ăn thấy danh tính quân úp bị bắt.</p></details>}
    </XiangqiPanel>
    <XiangqiPanel className="xq-side-actions">
      <h2 className="sr-only">Thao tác ván đấu</h2>
      {playing ? <div className="xq-action-pair"><XiangqiButton variant="secondary" busy={action.busy} disabled={!connected} onClick={() => void action.run(() => action.command('xiangqi:draw', { code: room.code }))}><XiangqiIcon name="draw" size={16} />{state?.drawOffer ? state.drawOffer === socket?.id ? 'Hủy đề nghị hòa' : 'Đồng ý hòa' : 'Đề nghị hòa'}</XiangqiButton><XiangqiButton variant="danger" busy={action.busy} disabled={!connected} onClick={() => void action.run(async () => { if (await dialog.confirm('Đầu hàng ván cờ tướng này?')) await action.command('match:resign', { code: room.code }) })}><XiangqiIcon name="resign" size={15} />Đầu hàng</XiangqiButton></div> : <p className="xq-muted">{state?.winner ? 'Ván đấu đã khép lại.' : mine ? 'Sẵn sàng để khai cuộc.' : 'Bạn đang xem kỳ cuộc.'}</p>}
      {state?.drawOffer && !state.winner && <p className="xq-callout" role="status">{state.drawOffer === socket?.id ? 'Đã gửi đề nghị hòa.' : 'Đối thủ đề nghị hòa.'}</p>}
      <XiangqiButton variant="quiet" className="xq-report" onClick={() => void action.run(async () => { const reason = await dialog.prompt('Lý do báo cáo phòng:'); if (reason) { await platformApi('/reports', { roomCode: room.code, reason }); setNotice('Đã gửi báo cáo.') } })}><ShieldAlert size={14} />Báo cáo</XiangqiButton>
      {notice && <p role="status" className="xq-muted">{notice}</p>}{action.error && <p role="alert" className="field-error">{action.error}</p>}
    </XiangqiPanel>
    <XiangqiPanel className="xq-conversation">
      <div className="xq-tabs" role="tablist" aria-label="Thông tin ván">
        {tabs.map((item, index) => <button key={item.key} ref={node => { tabRefs.current[index] = node }} id={`xq-tab-${item.key}`} type="button" role="tab" aria-selected={tab === item.key} tabIndex={tab === item.key ? 0 : -1} aria-controls={`xq-panel-${item.key}`} onClick={() => setTab(item.key)} onKeyDown={event => navigateTab(event, index)}>{item.key === 'people' ? <Eye size={15} /> : <XiangqiIcon name={item.key === 'moves' ? 'scroll' : 'chat'} size={15} />}{item.label}{item.key === 'chat' && chatCount > seenChat && <i aria-label="Có tin nhắn mới" />}</button>)}
      </div>
      <section ref={movesPanel} className="xq-tab-content" role="tabpanel" id="xq-panel-moves" aria-labelledby="xq-tab-moves" hidden={tab !== 'moves'}>
        <div className="xq-move-columns" aria-hidden="true"><span>NƯỚC</span><span>ĐỎ</span><span>ĐEN</span></div>
        {moves.length ? <ol className="xq-move-list" aria-label="Các nước đã đi">{Array.from({ length: Math.ceil(moves.length / 2) }, (_, index) => <li key={index}><span>{index + 1}.</span>{[moves[index * 2], moves[index * 2 + 1]].map((move, column) => <strong key={column} className={move === moves.at(-1) ? 'xq-latest-move' : ''}>{move ? <><span className="sr-only">{move.piece.revealed ? XIANGQI_PIECE_NAMES[move.piece.role] : 'Quân úp'} {move.piece.color === 'r' ? 'đỏ' : 'đen'} </span><XiangqiPiece color={move.piece.color} role={move.piece.revealed ? move.piece.role : null} className="xq-move-glyph" />{move.from} → {move.to}</> : '—'}</strong>)}</li>)}</ol> : <div className="xq-empty"><BookOpen size={26} /><strong>Kỳ phổ đang chờ nước đầu</strong><p>Mỗi nước đi được ghi lại tại đây.</p></div>}
      </section>
      <section className="xq-tab-content xq-chat-content" role="tabpanel" id="xq-panel-chat" aria-labelledby="xq-tab-chat" hidden={tab !== 'chat'}><RoomChat socket={connected ? socket : null} room={room} currentSocketId={socket?.id ?? ''} /></section>
      <section className="xq-tab-content" role="tabpanel" id="xq-panel-people" aria-labelledby="xq-tab-people" hidden={tab !== 'people'}>
        <h3 className="xq-list-title">Kỳ thủ · {room.players.length}/{room.maxPlayers}</h3>
        <ul className="xq-people" aria-label="Danh sách thành viên">{room.players.map(player => <li key={player.socketId}><i className={player.connected === false ? 'offline' : ''} /><span><strong>{xiangqiPlayerName(player)}</strong><small>{player.isBot ? 'BOT' : player.socketId === socket?.id ? 'Bạn' : 'Kỳ thủ'}{player.ready ? ' · Sẵn sàng' : ''}</small></span>{room.hostSocketId === socket?.id && player.socketId !== socket.id && !room.matchmakingManaged && <details className="xq-member-menu"><summary aria-label={'Quản lý ' + xiangqiPlayerName(player)}>•••</summary><div>{!player.isBot && <button onClick={() => void action.run(() => action.command('room:moderate', { code: room.code, target: player.socketId, action: 'TRANSFER' }))}>Chuyển chủ phòng</button>}<button onClick={() => void action.run(() => action.command('room:moderate', { code: room.code, target: player.socketId, action: player.muted ? 'UNMUTE' : 'MUTE' }))}>{player.muted ? 'Mở chat' : 'Tắt chat'}</button><button onClick={() => void action.run(async () => { if (await dialog.confirm('Mời ' + xiangqiPlayerName(player) + ' ra khỏi phòng?')) await action.command('room:moderate', { code: room.code, target: player.socketId, action: 'KICK' }) })}>Mời ra</button></div></details>}</li>)}</ul>
        <h3 className="xq-list-title">Khán giả · {room.spectators?.length ?? 0}</h3>
        {room.spectators?.length ? <ul className="xq-people">{room.spectators.map(person => <li key={person.socketId}><Eye size={15} /><span>{person.nickname}</span></li>)}</ul> : <p className="xq-muted">Chưa có khán giả.</p>}
      </section>
    </XiangqiPanel>
    <details className="xq-panel xq-settings"><summary><XiangqiIcon name="settings" size={16} /><span>Tùy chỉnh kỳ đài</span></summary><div className="xq-settings-body">
      <p className="xq-muted">Bàn Hoàng Mộc · Màu quân bốc ngẫu nhiên mỗi ván.</p>
      <div className="xq-action-pair"><XiangqiButton variant="secondary" onClick={flip}><XiangqiIcon name="flip" size={15} />Xoay bàn cờ</XiangqiButton><XiangqiButton variant="secondary" aria-pressed={sound} onClick={toggleSound}>{sound ? <Volume2 size={15} /> : <VolumeX size={15} />}{sound ? 'Âm thanh bật' : 'Âm thanh tắt'}</XiangqiButton></div><p className="xq-muted">Bàn cờ luôn hiển thị chính diện.</p>
    </div></details>
  </aside>
}
