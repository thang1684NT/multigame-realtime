import type { ActiveRoom, PlayerInfo } from '@multigame/contracts'
import { Check, Clock3, Crown, Timer, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { chessPositionView } from '../../../games/chess/hooks/useChessPosition'
import { CapturedRail } from '../../../games/chess/components/CapturedRail'
import { ChessPiece } from '../../../games/chess/components/ChessPiece'
import { usePlayerCosmetics } from '../../cosmetics/hooks/useCosmetics'
import { mediaUrl } from '../../../utils/media'
import { playGameSound } from '../../../games/shared/hooks/turn-sound'
import { Avatar } from '../../../components/common/Avatar'
import { useDialog } from '../../../components/ui/DialogProvider'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../hooks/useRoomActions'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { useBoardView } from '../context/BoardViewContext'
import { XiangqiRankBadge } from '../../xiangqi/XiangqiRank'
import { XIANGQI_GLYPHS } from '@multigame/contracts/xiangqi'
import { useQueries } from '@tanstack/react-query'
import { platformApi, type Player } from '../../../services/api'

const time = (milliseconds: number) =>
  `${Math.floor(Math.max(0, milliseconds) / 60000)}:${String(Math.floor(Math.max(0, milliseconds) / 1000) % 60).padStart(2, '0')}`

function useWakeAt(next: number) {
  const [, setNow] = useState(Date.now)
  useEffect(() => {
    if (!Number.isFinite(next)) return
    let timer: number
    function wake() {
      const now = Date.now()
      if (now < next) timer = window.setTimeout(wake, next - now)
      else setNow(now)
    }
    wake()
    return () => window.clearTimeout(timer)
  }, [next])
}

export function ReadyCountdown({ deadline }: { deadline: number }) {
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  useWakeAt(seconds ? deadline - (seconds - 1) * 1000 : Infinity)
  return <>Bấm Sẵn sàng trong {seconds}s</>
}

export function RoomPlayers({ room, arena = false }: { room: ActiveRoom; arena?: boolean }) {
  const viewedPlayer = useBoardView()
  const myGameName = useAppStore(state => state.account?.username)
  const now = Date.now(),
    socketId = useAppStore((state) => state.socket?.id),
    action = useRoomActions(),
    dialog = useDialog()
  const state = room.caroState ?? room.chessState ?? room.xiangqiState,
    finished = Boolean(state?.winner || room.unoState?.winnerSocketId || room.pictionaryState?.status === 'FINISHED'),
    playing = Boolean((state && !state.winner) || room.unoState?.status === 'PLAYING' || room.pictionaryState?.status === 'DRAWING')
  const countdown = Boolean(state?.startsAt && now < state.startsAt)
  const captured = useMemo(() => room.chessState ? chessPositionView(room.chessState).captured : null,
    [room.chessState?.fen, room.chessState?.pgn])
  const warned = useRef('')
  const activeId = room.caroState
    ? room.caroState.players[room.caroState.currentTurn].socketId
    : room.chessState?.players[room.chessState.turn].socketId ?? room.xiangqiState?.players[room.xiangqiState.turn].socketId ?? room.unoState?.currentSocketId
  const turnSeconds = state?.turnDeadlineAt ? Math.max(0, Math.ceil((state.turnDeadlineAt - now) / 1000)) : null
  const totalDeadline = room.caroState?.clock
    ? room.caroState.clock.lastTick + room.caroState.clock.remaining[room.caroState.currentTurn]
    : room.chessState && room.chessState.remaining[room.chessState.turn] >= 0
      ? room.chessState.lastTick + room.chessState.remaining[room.chessState.turn]
      : room.xiangqiState && room.xiangqiState.remaining[room.xiangqiState.turn] >= 0
        ? room.xiangqiState.lastTick + room.xiangqiState.remaining[room.xiangqiState.turn]
        : Infinity
  const turnDeadline = state?.turnDeadlineAt ?? Infinity
  const totalRemaining = totalDeadline - Math.min(now, turnDeadline)
  const skippedUntil = arena && state && 'lastSkippedTurn' in state && state.lastSkippedTurn
    ? state.lastSkippedTurn.at + 4000 : 0
  // The turn rounds up, the total rounds down. Wake only when a visible value changes.
  let next = skippedUntil > now ? skippedUntil : Infinity
  if (playing && state) {
    if (state.startsAt && now < state.startsAt) next = Math.min(next, state.startsAt)
    else if (now < turnDeadline) {
      if (Number.isFinite(turnDeadline)) next = Math.min(next, now + ((turnDeadline - now) % 1000 || 1000))
      if (Number.isFinite(totalDeadline) && totalRemaining >= 1000)
        next = Math.min(next, now + (totalDeadline - now) % 1000 + 1)
    }
  }
  useWakeAt(playing && state ? next : Infinity)
  const warningSeconds = Math.min(turnSeconds ?? Infinity, Math.ceil(totalRemaining / 1000))
  useEffect(() => {
    if (!playing || countdown || activeId !== socketId || warningSeconds < 1 || warningSeconds > 5) return
    const key = `${state?.turnDeadlineAt}:${warningSeconds}`
    if (warned.current === key) return
    warned.current = key
    playGameSound('warning')
  }, [playing, countdown, activeId, socketId, warningSeconds, state?.turnDeadlineAt])
  const host = room.hostSocketId === socketId
  const { players: appearances, frame: localFrame } = usePlayerCosmetics(room.players)
  const chessTargets = room.game === 'CHESS' ? room.players.filter(player => !player.isBot && player.registered && player.accountId) : []
  const chessProfileQueries = useQueries({
    queries: chessTargets.map(player => ({
      queryKey: ['player-chess-rating', player.accountId],
      queryFn: ({ signal }: { signal: AbortSignal }) => platformApi<Player>('/players/' + player.accountId, undefined, 'GET', signal),
      staleTime: 60000
    }))
  })
  const chessRatingFor = (player: PlayerInfo) => {
    if (room.game !== 'CHESS') return undefined
    if (player.rating !== undefined) return { rating: player.rating, placementPlayed: player.placementPlayed ?? 10 }
    if (player.isBot) return player.botElo !== undefined ? { rating: player.botElo, placementPlayed: 10 } : undefined
    const index = chessTargets.findIndex(target => target.accountId === player.accountId)
    const row = index >= 0 ? chessProfileQueries[index]?.data?.chessRatings?.find(item => item.pool === (room.settings?.chessPool ?? 'BLITZ')) : undefined
    return row ? { rating: row.rating, placementPlayed: row.placementPlayed } : undefined
  }
  const picture = room.pictionaryState
  const pictureStatus = (id: string) =>
    !picture || !playing ? null : !picture.scores[id] ? 'Đang xem' : picture.drawerSocketId === id ? 'Đang vẽ' : picture.guessedSocketIds.includes(id) ? 'Đã đoán đúng' : 'Đang đoán'
  const points = (id: string) => picture?.scores[id]?.score ?? 0
  const players = picture
    ? [...room.players].sort((a, b) => points(b.socketId) - points(a.socketId))
    : arena
    ? [...room.players].sort(
        (a, b) => Number(b.socketId === (viewedPlayer ?? socketId)) - Number(a.socketId === (viewedPlayer ?? socketId))
      )
    : room.players
  function clock(player: PlayerInfo) {
    const caro = room.caroState,
      chess = room.chessState,
      xiangqi = room.xiangqiState
    const mark = caro
      ? caro.players.X.socketId === player.socketId
        ? 'X'
        : 'O'
      : chess
        ? chess.players.w.socketId === player.socketId
          ? 'w'
          : 'b'
        : xiangqi ? xiangqi.players.r.socketId === player.socketId ? 'r' : 'b' : ''
    const active =
      !finished && !countdown &&
      (caro
        ? caro.currentTurn === mark
        : chess
          ? chess.turn === mark
          : xiangqi ? xiangqi.turn === mark
          : room.unoState ? room.unoState.currentSocketId === player.socketId
          : room.pictionaryState?.drawerSocketId === player.socketId)
    const remaining = caro?.clock
      ? caro.clock.remaining[mark as 'X' | 'O'] - (active ? Math.max(0, Math.min(now, caro.turnDeadlineAt ?? now) - caro.clock.lastTick) : 0)
      : chess && chess.remaining[mark as 'w' | 'b'] >= 0
        ? chess.remaining[mark as 'w' | 'b'] - (active ? Math.max(0, Math.min(now, chess.turnDeadlineAt ?? now) - chess.lastTick) : 0)
        : xiangqi && xiangqi.remaining[mark as 'r' | 'b'] >= 0
          ? xiangqi.remaining[mark as 'r' | 'b'] - (active ? Math.max(0, Math.min(now, xiangqi.turnDeadlineAt ?? now) - xiangqi.lastTick) : 0)
          : null
    return { mark, active, remaining, seconds: turnSeconds }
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
          const urgent = active && playing && ((seconds !== null && seconds <= 5) || (remaining !== null && remaining <= 10000))
          const appearance = player.accountId ? appearances[player.accountId] : undefined
          const gameName = (mine ? myGameName : appearance?.username) || player.nickname
          const frame = arena ? localFrame : undefined
          return (
            <li
              key={player.socketId}
              data-side={mark}
              className={`player-tile ${picture?.guessedSocketIds.includes(player.socketId) && playing ? 'has-guessed' : ''} ${frame ? 'has-player-frame' : ''} ${mine ? 'is-self' : ''} ${active && playing ? 'has-turn' : ''} ${urgent ? 'time-critical' : ''} ${player.ready && !playing ? 'is-ready' : ''}`}
            >
              {frame?.theme.frameImage && <span className="player-skin-ornament" style={{ backgroundImage: `url("${mediaUrl(frame.theme.frameImage)}")` }} aria-hidden="true" />}
              <div className="player-identity">
                {arena ? (
                  <div className="player-emblem" aria-hidden="true">
                    {appearance?.avatarPath ? <img className="player-avatar-image" src={mediaUrl(appearance.avatarPath)} alt="" /> : player.avatarPath ? <img className="player-avatar-image" src={mediaUrl(player.avatarPath)} alt="" referrerPolicy="no-referrer" /> : room.chessState
                      ? <ChessPiece piece={mark === 'w' ? 'N' : 'n'} />
                      : <span className={`player-emblem-mark mark-${mark.toLowerCase()}`}>{room.xiangqiState ? XIANGQI_GLYPHS[mark as 'r' | 'b'].K : mark || player.nickname.slice(0, 1)}</span>}
                    {player.socketId === room.hostSocketId && <Crown className="player-emblem-crown" size={20} />}
                    <i className={player.connected === false ? 'is-offline' : ''} />
                  </div>
                ) : <Avatar name={gameName} src={appearance?.avatarPath ?? player.avatarPath} online={player.connected !== false} />}
                <div className="person-name">
                  <strong title={gameName}>
                    {gameName}
                    {!arena && player.socketId === room.hostSocketId && <Crown size={12} />}
                  </strong>
                  <small>
                    {arena && <i className={player.connected === false ? 'is-offline' : ''} aria-hidden="true" />}
                    {player.connected === false && !mine
                        ? 'Mất kết nối'
                        : pictureStatus(player.socketId)
                          ? `${pictureStatus(player.socketId)}${mine ? ' · Bạn' : ''}`
                          : mine
                            ? 'Bạn'
                            : player.ready && !playing
                              ? 'Sẵn sàng'
                              : 'Người chơi'}
                    {mark && ` · ${mark === 'w' ? 'Trắng' : mark === 'b' ? 'Đen' : mark === 'r' ? 'Đỏ' : mark}`}
                  </small>
                  {room.game === 'CHESS' && (() => {
                    const chessRating = chessRatingFor(player)
                    return chessRating
                      ? <RankBadge rating={chessRating.rating} placementPlayed={chessRating.placementPlayed} compact />
                      : <small>{player.registered ? 'Chưa xếp hạng' : player.isBot ? '' : 'Giải trí'}</small>
                  })()}
                  {room.game === 'XIANGQI' && player.rating !== undefined && <XiangqiRankBadge rating={player.rating} placementPlayed={player.placementPlayed ?? 0} />}
                </div>
                {picture && (
                  <b className="player-score">
                    {points(player.socketId)}
                    <span className="sr-only"> điểm</span>
                  </b>
                )}
              </div>
              {host && !mine && !room.matchmakingManaged && (
                  <details className="row-menu" onKeyDown={event => {
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      event.stopPropagation()
                      event.currentTarget.open = false
                      event.currentTarget.querySelector('summary')?.focus()
                    }
                  }}>
                    <summary aria-label={'Quản lý ' + gameName}>•••</summary>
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
              {state && (
                <div className="player-clock-row">
                  <span
                    className={`player-total-time ${remaining === null ? 'is-unlimited' : ''}`}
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
                    <span className="ready-waiting-label"><Clock3 size={12} />CHƯA SẴN SÀNG</span>
                  )}
                  {mine && !room.matchmakingManaged && (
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
              {active && playing && (state?.turnSeconds ?? 0) > 0 && (
                <div className="turn-progress" aria-hidden="true">
                  <i
                    style={{
                      width:
                        Math.max(0, Math.min(100, ((seconds ?? 0) / (state?.turnSeconds || 1)) * 100)) + '%'
                    }}
                  />
                </div>
              )}
              {arena && <div className="player-turn-status">
              <span className="player-turn-label">{finished ? 'Ván đã kết thúc' : countdown ? 'Sắp bắt đầu' : active ? mine ? 'Lượt của bạn' : 'Đang đi cờ' : 'Đang chờ lượt'}</span>
              {urgent && (
                <p className="time-warning" role="status"><TriangleAlert size={13} />
                  {seconds !== null && seconds <= 5 ? `Còn ${seconds} giây · ${room.xiangqiState || room.chessState?.turnTimeout === 'LOSS' ? 'Hết giờ xử thua' : 'Hết giờ sẽ chuyển lượt'}` : 'Sắp hết tổng thời gian!' }
                </p>
              )}
              </div>}
              {arena && captured && (mark === 'w' || mark === 'b') && (
                <CapturedRail pieces={captured[mark]} name={player.nickname} mine={mine} />
              )}
            </li>
          )
        })}
      </ul>
      {playing && state && 'lastSkippedTurn' in state && state.lastSkippedTurn && now < skippedUntil && (
        <div className="turn-skipped-notice" role="status" key={state.lastSkippedTurn.at}>
          <Timer size={16} />
          {state.lastSkippedTurn.nickname} hết giờ.{state.lastSkippedTurn.automaticMove
            ? ` Tự động đi ${state.lastSkippedTurn.automaticMove} để giải chiếu, đã chuyển lượt.`
            : ' Đã chuyển lượt cho đối thủ.'}
        </div>
      )}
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
