import {
  Eye,
  Maximize2,
  Minimize2,
  Bot,
  Check,
  Copy,
  KeyRound,
  Link2,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Settings2,
  UserPlus
} from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Field, Select } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { gameHubPath } from '../../../lib/game-navigation'
import { gameRegistry } from '../../../games/game-registry'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import RoomChat from '../../chat/components/RoomChat'
import { MatchResult } from '../../game/components/MatchResult'
import { GameStartEffect } from '../../game/components/GameStartEffect'
import { MatchScoreboard } from '../../game/components/MatchScoreboard'
import { RoomSidebar } from './RoomSidebar'
import { useLobbyStore } from '../../lobby/stores/lobby.store'
import { useRoomActions } from '../hooks/useRoomActions'
import { InvitePicker } from './InvitePicker'
import { ReadyCountdown, RoomPlayers } from './RoomPlayers'
import { RoomSettings } from './RoomSettings'
import { xuBothAccepted } from '../../xu/hooks'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { CHESS_POOLS } from '@multigame/contracts/chess'
import { GameBackButton } from '../../../components/common/GameBackButton'
import { useFullscreen } from '../hooks/useFullscreen'
import { BoardViewContext } from '../context/BoardViewContext'
import { FloatingRoomChat } from './FloatingRoomChat'
import { ChessSidebar } from '../../../games/chess/components/ChessSidebar'
import { XiangqiRoom } from '../../../games/xiangqi/components/XiangqiRoom'
import { UnoRoom } from '../../../games/uno/UnoRoom'
export default function RoomPage() {
  const { code = '' } = useParams(),
    { room, socket, connected, account } = useAppStore(),
    action = useRoomActions(),
    dialog = useDialog()
  const [panel, setPanel] = useState<'settings' | 'invite' | 'chat' | null>(null),
    [difficulty, setDifficulty] = useState('medium'),
    [botElo, setBotElo] = useState(1000)
  const fullscreen = useFullscreen()
  const [viewedPlayer, setViewedPlayer] = useState<string | null>(null)
  useEffect(() => {
    setViewedPlayer(null)
    setPanel(null)
  }, [code])
  useEffect(() => {
    if (!room && connected) {
      const entry = { kind: 'join' as const, code: code.toUpperCase(), spectator: new URLSearchParams(window.location.search).get('spectate') === '1' }
      useLobbyStore.getState().setDialog(entry)
      return () => {
        // Recovery or navigation must dismiss only this automatically opened dialog.
        if (useLobbyStore.getState().dialog === entry) useLobbyStore.getState().setDialog(null)
      }
    }
  }, [room, connected, code])
  if (!room || room.code !== code.toUpperCase())
    return (
      <section className="room-entry">
        <h1>Cuộc vui đang chờ bạn</h1>
        <p>
          Tham gia phòng <strong>{code.toUpperCase()}</strong>
        </p>
        <Button
          onClick={() =>
            useLobbyStore.getState().setDialog({ kind: 'join', code: code.toUpperCase() })
          }
        >
          Nhập thông tin để vào phòng
        </Button>
        <Link to="/">Về khám phá</Link>
      </section>
    )
  // A configuration update can switch the entire room layout while its dialog is open.
  if (room.game === 'XIANGQI') return <XiangqiRoom room={room} panel={panel === 'chat' ? null : panel} setPanel={setPanel} />
  if (room.game === 'UNO') return <UnoRoom room={room} panel={panel === 'chat' ? null : panel} setPanel={setPanel} />
  if (room.game === 'MEONO') return <Suspense fallback={<Loading label="Đang mở bàn Mèo Nổ…" />}><gameRegistry.MEONO.Component /></Suspense>
  const meta = GAME_META[room.game],
    Game = gameRegistry[room.game].Component,
    host = room.hostSocketId === socket?.id,
    self = room.players.find((player) => player.socketId === socket?.id)
  const started = Boolean(room.caroState || room.chessState || room.xiangqiState || room.pictionaryState || room.unoState),
    finished = Boolean(
      room.caroState?.winner ||
      room.chessState?.winner ||
      room.xiangqiState?.winner ||
      room.unoState?.winnerSocketId ||
      room.pictionaryState?.status === 'FINISHED'
    )
  // Pictionary lays out its own players and chat around the board once a game is on.
  const inlinePanels = room.game === 'PICTIONARY' && started
  const readyDeadline = room.matchId ? undefined : room.readyDeadlineAt || undefined
  const canStart = host && !started && !readyDeadline && room.players.length >= meta.minimum && xuBothAccepted(room)
  const waitingForBot = room.players.some(player => player.isBot && !player.ready && player.botReadyAt !== undefined)
  const perspective = room.players.some(player => player.socketId === viewedPlayer) ? viewedPlayer : room.players[0]?.socketId ?? null
  const ready = () =>
    action.run(() => action.command('room:ready', { code: room.code, ready: !self?.ready }))
  return (
    <section ref={fullscreen.ref} className={`room-screen ${started && room.game !== 'PICTIONARY' ? 'board-room' : ''} ${fullscreen.active ? 'is-fullscreen' : ''}`}>
      <header className="room-header">
        <div className="room-title">
          {fullscreen.active && <GameBackButton roomCode={room.code} />}
          <div>
            {room.matchmakingManaged ? <h1 className="match-heading">{meta.name}{room.settings?.chessPool && ` · ${CHESS_POOLS[room.settings.chessPool].label} ${CHESS_POOLS[room.settings.chessPool].clock}`}</h1> : <>
              <span className="eyebrow">{meta.name} · {room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Chơi vui'}</span>
              <h1>{room.name}</h1>
            </>}
          </div>
        </div>
        <div className="room-header-tools">
          {started && room.game !== 'PICTIONARY' && <Button variant="ghost" className="fullscreen-button" onClick={() => void fullscreen.toggle()} aria-label={fullscreen.active ? 'Thoát toàn màn hình' : 'Toàn màn hình'}>
            {fullscreen.active ? <Minimize2 size={18} /> : <Maximize2 size={18} />}<span>{fullscreen.active ? 'Thu nhỏ' : 'Toàn màn hình'}</span>
          </Button>}
          <button
            className="room-code-chip"
            onClick={() =>
              void navigator.clipboard
                .writeText(room.code)
                .then(() => toast('Đã sao chép mã phòng.'))
                .catch(() => toast('Không sao chép được. Mã phòng: ' + room.code, 'info'))
            }
          >
            <span data-testid="active-room-code">{room.code}</span>
            <Copy size={15} />
          </button>
          {room.settings?.locked && <LockKeyhole size={17} aria-label="Phòng khóa" />}
          {room.hasPassword && <KeyRound size={17} aria-label="Có mật khẩu" />}
          {self && !account?.isGuest && (
            <button
              className="icon-button"
              aria-label="Mời bạn vào phòng"
              onClick={() => setPanel('invite')}
            >
              <UserPlus size={20} />
            </button>
          )}
          {self && started && room.settings?.allowSpectators && <button type="button" className="icon-button" aria-label="Sao chép liên kết xem trận" onClick={() =>
            void navigator.clipboard.writeText(`${window.location.origin}/rooms/${room.code}?spectate=1`)
              .then(() => toast('Đã sao chép liên kết xem trận.'))
              .catch(() => toast('Vào xem bằng mã phòng: ' + room.code, 'info'))
          }><Eye size={18} /></button>}
          {host && (
            <button
              className="icon-button"
              aria-label="Cài đặt phòng"
              onClick={() => setPanel('settings')}
            >
              <Settings2 size={20} />
            </button>
          )}
          <button
            className="icon-button leave-room"
            aria-label="Rời phòng"
            onClick={() =>
              void action.run(async () => {
                if (
                  !self || !started ||
                  finished ||
                  (await dialog.confirm('Rời ván đang chơi? Ván của bạn có thể bị xử thua.'))
                )
                  await action.leave(gameHubPath(room))
              })
            }
          >
            <LogOut size={19} />
          </button>
        </div>
      </header>
      {fullscreen.error && <p className="field-error" role="alert">{fullscreen.error}</p>}
      {!self && started && room.game !== 'PICTIONARY' && <div className="spectator-toolbar">
        <span><Eye size={16} />Đang xem</span>
        <div role="group" aria-label="Góc nhìn người chơi">
          {room.players.map((player, index) => <button type="button" key={player.socketId}
            aria-pressed={perspective === player.socketId}
            onClick={() => setViewedPlayer(player.socketId)}>
            <span>{room.game === 'CHESS' ? index === 0 ? 'Trắng' : 'Đen' : index === 0 ? 'X' : 'O'}</span>{player.nickname}
          </button>)}
        </div>
      </div>}
      <BoardViewContext.Provider value={!self ? perspective : null}>
      <div
        className={`room-workspace ${inlinePanels ? 'pictionary-workspace' : ''} ${started ? 'playing' : ''} ${started && room.game !== 'PICTIONARY' ? 'board-workspace' : ''} ${started && room.game === 'CHESS' ? 'chess-workspace' : ''}`}
      >
        <section className="room-stage">
          {started ? (
            <div
              className={`game-screen ${room.game === 'CARO' ? 'board-arena' : room.game === 'CHESS' ? 'chess-arena' : ''}`}
            >
              {room.game !== 'PICTIONARY' && <RoomPlayers room={room} arena />}
              <Suspense fallback={<Loading label="Đang chuẩn bị bàn chơi…" />}>
                <Game />
              </Suspense>
            </div>
          ) : (
            <div className={`waiting-stage ${meta.art}`}>
              <div
                className="waiting-art"
                style={
                    { '--game-art': `url(/artwork/${meta.art}-dark.png)` } as React.CSSProperties
                }
              />
              <div className="waiting-content">
                <span className="eyebrow">SẴN SÀNG CHO VÁN MỚI</span>
                <h2>{meta.name}</h2>
                <p>
                  {room.players.length}/{room.maxPlayers} người chơi ·{' '}
                  {room.players.length < meta.minimum
                    ? room.game === 'PICTIONARY'
                      ? `Cần thêm ${meta.minimum - room.players.length} người nữa để bắt đầu`
                      : 'Đang chờ thêm bạn'
                    : waitingForBot ? 'Đang chờ máy sẵn sàng…' : 'Đủ người. Cùng sẵn sàng nhé!'}
                </p>
                {readyDeadline && <p className="ready-countdown" role="timer" aria-live="polite">Đã ghép được trận! {self?.ready ? 'Chờ đối thủ xác nhận…' : <ReadyCountdown deadline={readyDeadline} />}</p>}
                <div className="waiting-actions">
                  {self && (
                    <Button
                      variant={self.ready ? 'secondary' : 'primary'}
                      busy={action.busy}
                      onClick={() => void ready()}
                    >
                      <Check size={18} />
                      {self.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
                    </Button>
                  )}
                  {self && room.game === 'PICTIONARY' && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        const link = `${window.location.origin}/rooms/${room.code}`
                        void navigator.clipboard
                          .writeText(link)
                          .then(() => toast(room.hasPassword ? 'Đã sao chép link mời. Nhớ gửi cả mật khẩu phòng.' : 'Đã sao chép link mời.'))
                          .catch(() => toast('Gửi bạn bè link này: ' + link, 'info'))
                      }}
                    >
                      <Link2 size={17} />
                      Sao chép link mời
                    </Button>
                  )}
                  {canStart && (
                    <Button
                      disabled={waitingForBot}
                      busy={action.busy}
                      onClick={() =>
                        void action.run(() => action.command('game:start', { code: room.code }))
                      }
                    >
                      Bắt đầu {meta.name.toLocaleLowerCase('vi')} →
                    </Button>
                  )}
                </div>
                {host && room.game !== 'PICTIONARY' && room.settings?.mode !== 'RANKED' && room.players.length < room.maxPlayers && (
                  <div className="bot-picker">
                    {room.game === 'CHESS' ? <>
                      <Field id="bot-elo" label="Elo bot luyện tập (500–3000)">
                        <Select id="bot-elo" value={botElo} onChange={event => setBotElo(Number(event.target.value))}>
                          {Array.from({ length: 26 }, (_, index) => 500 + index * 100).map(elo => <option key={elo} value={elo}>{elo} Elo</option>)}
                        </Select>
                      </Field>
                      <RankBadge rating={botElo} compact />
                    </> :
                    <Field id="bot-level" label="Chơi cùng bot">
                      <Select
                        id="bot-level"
                        value={difficulty}
                        onChange={(event) => setDifficulty(event.target.value)}
                      >
                        <option value="easy">Dễ</option>
                        <option value="medium">Vừa</option>
                        <option value="hard">Khó</option>
                      </Select>
                    </Field>}
                    <Button
                      variant="secondary"
                      busy={action.busy}
                      onClick={() =>
                        void action.run(() =>
                           action.command('room:bot', { code: room.code, ...(room.game === 'CHESS' ? { elo: botElo } : { difficulty }) })
                        )
                      }
                    >
                      <Bot size={17} />
                      Thêm bot
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
          <MatchResult room={room} />
          {!finished && started && <GameStartEffect matchId={room.matchId} startsAt={(room.caroState ?? room.chessState ?? room.xiangqiState)?.startsAt ?? room.unoState?.startsAt} />}
          {!connected && fullscreen.active && (
            <p className="connection-banner" role="status">
              Đang kết nối lại. Phòng được giữ chỗ tối đa 60 giây.
            </p>
          )}
          {action.error && (
            <p className="field-error" role="alert">
              {action.error}
            </p>
          )}
        </section>
        {!inlinePanels && <aside className="room-sidebar">
          {!started && <RoomPlayers room={room} />}
          {started && <MatchScoreboard room={room} />}
          {!fullscreen.active && room.chessState && <ChessSidebar room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''} />}
          <RoomSidebar
            room={room}
            socket={connected ? socket : null}
            currentSocketId={socket?.id ?? ''}
          />
        </aside>}
      </div>
      </BoardViewContext.Provider>
      {fullscreen.active && <FloatingRoomChat key={room.code} room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''}
        actions={self && room.chessState && !finished ? <ChessSidebar compact room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''} /> : undefined} />}
      {!fullscreen.active && !inlinePanels && <button
        className="mobile-chat-button"
        aria-label="Mở chat phòng"
        onClick={() => setPanel('chat')}
      >
        <MessageCircle size={23} />
      </button>}
      <Modal open={panel === 'settings'} onClose={() => setPanel(null)} title="Cài đặt phòng">
        {host && <RoomSettings key={room.code + room.game} room={room} />}
      </Modal>
      <Modal open={panel === 'invite'} onClose={() => setPanel(null)} title="Rủ bạn cùng chơi">
        <InvitePicker room={room} />
      </Modal>
      <Modal open={panel === 'chat'} onClose={() => setPanel(null)} title="Chat phòng">
        <RoomChat
          socket={connected ? socket : null}
          room={room}
          currentSocketId={socket?.id ?? ''}
        />
      </Modal>
    </section>
  )
}
