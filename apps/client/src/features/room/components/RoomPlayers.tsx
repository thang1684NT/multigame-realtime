import type { ActiveRoom, PlayerInfo } from '@multigame/contracts'
import { Check, Clock3, Crown, Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Avatar } from '../../../components/common/Avatar'
import { useDialog } from '../../../components/ui/DialogProvider'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../hooks/useRoomActions'

const time = (milliseconds: number) =>
  `${Math.floor(Math.max(0, milliseconds) / 60000)}:${String(Math.floor(Math.max(0, milliseconds) / 1000) % 60).padStart(2, '0')}`
export function RoomPlayers({ room, arena = false }: { room: ActiveRoom; arena?: boolean }) {
  const [now, setNow] = useState(Date.now()),
    socketId = useAppStore((state) => state.socket?.id),
    action = useRoomActions(),
    dialog = useDialog()
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [])
  const state = room.caroState ?? room.chessState,
    finished = Boolean(state?.winner || room.pictionaryState?.status === 'FINISHED'),
    playing = Boolean((state && !state.winner) || room.pictionaryState?.status === 'DRAWING')
  const host = room.hostSocketId === socketId
  const players = arena
    ? [...room.players].sort(
        (a, b) => Number(a.socketId === socketId) - Number(b.socketId === socketId)
      )
    : room.players
  function clock(player: PlayerInfo) {
    const caro = room.caroState,
      chess = room.chessState
    const mark = caro
      ? caro.players.X.socketId === player.socketId
        ? 'X'
        : 'O'
      : chess
        ? chess.players.w.socketId === player.socketId
          ? 'w'
          : 'b'
        : ''
    const active =
      !finished &&
      (caro
        ? caro.currentTurn === mark
        : chess
          ? chess.turn === mark
          : room.pictionaryState?.drawerSocketId === player.socketId)
    const remaining = caro?.clock
      ? caro.clock.remaining[mark as 'X' | 'O'] - (active ? now - caro.clock.lastTick : 0)
      : chess && chess.remaining[mark as 'w' | 'b'] >= 0
        ? chess.remaining[mark as 'w' | 'b'] - (active ? now - chess.lastTick : 0)
        : null
    const seconds = state?.turnDeadlineAt
      ? Math.max(0, Math.ceil((state.turnDeadlineAt - now) / 1000))
      : null
    return { mark, active, remaining, seconds }
  }
  return (
    <section className={`surface room-members ${arena ? 'arena-players' : ''}`}>
      <div className="section-heading">
        <h2>Người chơi</h2>
        <span className="tag">
          {room.players.length}/{room.maxPlayers}
        </span>
      </div>
      <ul aria-label="Danh sách thành viên" className="room-member-list">
        {players.map((player) => {
          const { mark, active, remaining, seconds } = clock(player),
            mine = player.socketId === socketId
          return (
            <li
              key={player.socketId}
              className={`player-tile ${active && playing ? 'has-turn' : ''} ${player.ready && !playing ? 'is-ready' : ''}`}
            >
              <div className="player-identity">
                <Avatar name={player.nickname} online={player.connected !== false} />
                <div className="person-name">
                  <strong>
                    {player.nickname}
                    {player.socketId === room.hostSocketId && <Crown size={12} />}
                  </strong>
                  <small>
                    {player.isBot
                      ? 'Bot'
                      : mine
                        ? 'Bạn'
                        : player.connected === false
                          ? 'Mất kết nối'
                          : player.ready && !playing
                            ? 'Sẵn sàng'
                            : 'Người chơi'}
                    {mark && ` · ${mark === 'w' ? 'Trắng' : mark === 'b' ? 'Đen' : mark}`}
                  </small>
                </div>
                {host && !mine && (
                  <details className="row-menu">
                    <summary aria-label={'Quản lý ' + player.nickname}>•••</summary>
                    <div>
                      {!player.isBot && (
                        <button
                          onClick={() =>
                            void action.run(() =>
                              action.command('room:moderate', {
                                code: room.code,
                                target: player.socketId,
                                action: 'TRANSFER'
                              })
                            )
                          }
                        >
                          Chuyển chủ phòng
                        </button>
                      )}
                      <button
                        onClick={() =>
                          void action.run(() =>
                            action.command('room:moderate', {
                              code: room.code,
                              target: player.socketId,
                              action: player.muted ? 'UNMUTE' : 'MUTE'
                            })
                          )
                        }
                      >
                        {player.muted ? 'Mở chat' : 'Tắt chat'}
                      </button>
                      <button
                        onClick={() =>
                          void action.run(async () => {
                            if (await dialog.confirm('Mời ' + player.nickname + ' ra khỏi phòng?'))
                              await action.command('room:moderate', {
                                code: room.code,
                                target: player.socketId,
                                action: 'KICK'
                              })
                          })
                        }
                      >
                        Mời ra
                      </button>
                    </div>
                  </details>
                )}
              </div>
              {state && (
                <div className="player-clock-row">
                  <span
                    className="player-total-time"
                    aria-label={'Thời gian còn lại của ' + player.nickname}
                  >
                    <Clock3 size={13} />
                    {remaining === null ? 'Không giới hạn' : time(remaining)}
                  </span>
                  {active && playing && seconds !== null && (
                    <span
                      className={`player-turn-time ${seconds <= 10 ? 'urgent' : ''}`}
                      role="timer"
                      aria-label={'Lượt của ' + player.nickname + ' còn ' + seconds + ' giây'}
                    >
                      <Timer size={13} />
                      {seconds}s / lượt
                    </span>
                  )}
                </div>
              )}
              {!playing && (
                <div className="player-ready-row">
                  {player.ready ? (
                    <span className="ready-label">
                      <Check size={14} />
                      SẴN SÀNG!
                    </span>
                  ) : (
                    <span className="muted">{finished ? 'Chờ ván mới' : 'Đang chuẩn bị'}</span>
                  )}
                  {mine && (
                    <button
                      className={player.ready ? 'text-link' : 'ready-small'}
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(() =>
                          action.command('room:ready', { code: room.code, ready: !player.ready })
                        )
                      }
                    >
                      {player.ready ? 'Hủy' : finished ? 'Sẵn sàng chơi lại' : 'Sẵn sàng'}
                    </button>
                  )}
                </div>
              )}
              {active && playing && state?.turnSeconds && (
                <div className="turn-progress" aria-hidden="true">
                  <i
                    style={{
                      width:
                        Math.max(0, Math.min(100, ((seconds ?? 0) / state.turnSeconds) * 100)) + '%'
                    }}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {Boolean(room.spectators?.length) && (
        <p className="spectator-count">{room.spectators?.length} người đang xem</p>
      )}
      {action.error && (
        <p role="alert" className="field-error">
          {action.error}
        </p>
      )}
    </section>
  )
}
