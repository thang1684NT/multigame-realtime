import type { GameKey } from '@multigame/contracts'
import { ArrowRight, LogIn, Plus, ScanLine, Search, Trophy, UsersRound } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Field, Select } from '../../components/ui/Field'
import { formatCompactCoins, XU_STAKE_PRESETS } from '../xu/hooks'
import { CHESS_POOLS, type ChessPool, type ChessCasualClock } from '@multigame/contracts/chess'
import { CASUAL_CLOCKS, type CasualClockPreset } from '@multigame/contracts/clocks'
import { ChessCasualLobby } from '../chess-ranks/ChessCasualLobby'
import { ChessRankedLobby } from '../chess-ranks/ChessRankedLobby'
import { useApiQuery } from '../../hooks/useApiQuery'
import type { Player } from '../../services/api'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Loading } from '../../components/feedback/Feedback'
import { Button } from '../../components/ui/Button'
import { GAME_META } from '../../constants/games'
import { useAppStore } from '../../stores/app.store'
import { useParty } from '../friendship/hooks/useParty'
import PublicRoomList from '../lobby/components/PublicRoomList'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { useTabsInHeader } from './context'
import { HubTabs, hubModeFrom } from './components/HubTabs'
import { PartyCard } from './components/PartyCard'
import { enterRoom } from '../../lib/game-navigation'
import XiangqiHub from '../xiangqi/XiangqiHub'
import UnoHub from '../uno-hub/UnoHub'
import { UNO_RANKS, unoRank } from '@multigame/contracts/uno'

const MeoHub = lazy(() => import('../meono-hub/MeoHub'))

export default function GameHubPage() {
  const { game } = useParams()
  const { search, hash } = useLocation()
  if (game === GAME_META.MEONO.slug) return <Suspense fallback={<Loading />}><MeoHub /></Suspense>
  if (game?.toLowerCase() === 'meono') return <Navigate replace to="/games/meo-no" />
  if (game?.toLowerCase() === 'xiangqi') return <XiangqiHub />
  if (game?.toLowerCase() === 'uno') return <Navigate replace to={{ pathname: `/games/${GAME_META.UNO.slug}`, search, hash }} />
  if (game?.toLowerCase() === GAME_META.UNO.slug) return <UnoHub />
  return <ClassicGameHubPage />
}

function ClassicGameHubPage() {
  const me = useApiQuery<Player>('me', '/me')
  const { game: gameParam = '' } = useParams(),
    [searchParams, setSearchParams] = useSearchParams(),
    navigate = useNavigate(),
    tabsInHeader = useTabsInHeader(),
    rooms = useAppStore((state) => state.rooms),
    room = useAppStore((state) => state.room),
    account = useAppStore((state) => state.account),
    connected = useAppStore((state) => state.connected),
    connectionError = useAppStore((state) => state.connectionError),
    sessionReady = useAppStore((state) => state.sessionReady),
    setDialog = useLobbyStore((state) => state.setDialog),
    setQueue = useLobbyStore((state) => state.setQueue),
     { busy, error, setError, run, command } = useRoomActions(),
    {
      party,
      loading: partyLoading,
      busy: partyBusy,
      error: partyError,
      refresh: refreshParty,
      create: createParty,
      join: joinParty,
      leave: leaveParty
    } = useParty(Boolean(account))

  const key = gameParam.toUpperCase(),
    game = key in GAME_META ? (key as GameKey)
      : (Object.entries(GAME_META).find(([, value]) => value.slug === gameParam.toLowerCase())?.[0] as GameKey | undefined) ?? null,
    meta = game ? GAME_META[game] : null,
    mode = hubModeFrom(searchParams.get('mode'))
  const [xuStake, setXuStake] = useState(0)
  const [clockFilter, setClockFilter] = useState<string | null>(null)
  const matchesClockFilter = (item: { timeSeconds?: number; increment?: number; turnSeconds?: number }) => {
    if (!clockFilter) return true
    const presets = Object.values(CASUAL_CLOCKS)
    const matches = (preset: { seconds: number; increment: number; turnSeconds?: number }) =>
      preset.seconds === item.timeSeconds && preset.increment === (item.increment ?? 0) && (preset.turnSeconds ?? 0) === (item.turnSeconds ?? 0)
    return clockFilter === 'CUSTOM' ? !presets.some(matches) : matches(CASUAL_CLOCKS[clockFilter as CasualClockPreset])
  }
  const pool = (searchParams.get('pool') && searchParams.get('pool')! in CHESS_POOLS ? searchParams.get('pool') : 'BLITZ') as ChessPool
  const setPool = (value: ChessPool) => setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('pool', value); return next }, { replace: true })

  useEffect(() => {
    setError('')
  }, [mode, setError])

  if (!game || !meta) return <Navigate to="/" replace />

  const chessCards = game === 'CHESS' && mode !== 'PARTY',
    isGuest = Boolean(account?.isGuest),
    rating = account?.ratings?.find((item) => item.game === game),
    inRoom = Boolean(room),
    canStart = connected && sessionReady && !inRoom,
    rankedAllowed = canStart && Boolean(account && !isGuest),
    isPartyHost = Boolean(party && account && party.hostId === account.id),
     gameRooms = rooms.filter((item) => item.mode !== 'RANKED' && item.game === game && (xuStake === 0 || item.xuStake === xuStake) && matchesClockFilter(item))

  const startQueue = (matchMode: 'CASUAL' | 'RANKED', withParty = false, clock?: ChessCasualClock) => {
    void run(async () => {
      const result = await command<{ waiting: boolean; code?: string }>('matchmaking:join', {
        game,
        mode: matchMode,
        ...(game === 'CHESS' && matchMode === 'RANKED' ? { pool } : {}),
        ...(matchMode === 'CASUAL' && game !== 'PICTIONARY' ? { xuStake: xuStake || 200 } : {}),
        ...(clock ? { clock } : {}),
        ...(withParty && party ? { partyCode: party.code } : {})
      })
      if (result.waiting) setQueue({ game, mode: matchMode, since: Date.now(), ...(clock ? { clock } : {}), ...(game === 'CHESS' && matchMode === 'RANKED' ? { pool } : {}) })
      else if (result.code) {
        const matched = useAppStore.getState().room
        if (matched?.code === result.code) enterRoom(navigate, matched)
      }
    })
  }

  const openCreateRoom = () =>
    setDialog({ kind: 'create', game, visibility: 'PUBLIC', mode: 'CASUAL' })
  const openJoinRoom = () => setDialog({ kind: 'join' })

  return (
    <section className={`game-hub-page ${chessCards ? 'chess-ranked-page' : ''} ${game === 'UNO' ? 'uno-hub-page' : ''}`}>
      {room && (
        <Link className="resume-banner" to={'/rooms/' + room.code}>
          <span className="pulse-dot" />
          Bạn đang ở phòng · {room.name}
          <span>
            Quay lại ván <ArrowRight size={16} />
          </span>
        </Link>
      )}

      <header className="game-hub-head">
        <div className="game-hub-title">
          {game !== 'UNO' && (
            <span className="game-hub-thumb" aria-hidden="true">
              <img className="art-dark" src={`/artwork/${meta.art}-dark.${game === 'XIANGQI' ? 'webp' : 'png'}`} alt="" />
              <img className="art-light" src={`/artwork/${meta.art}-light.${game === 'XIANGQI' ? 'webp' : 'png'}`} alt="" />
            </span>
          )}
          <div>
            {game === 'UNO' && <span className="eyebrow uno-hub-eyebrow">{meta.eyebrow}</span>}
            <h1>{meta.name}</h1>
            <span className="hub-meta">
              <UsersRound size={15} />
              {meta.people} · {meta.tagline}
            </span>
            {game === 'UNO' && (
              <span className="uno-hub-chips">
                <span>30 giây mỗi lượt</span>
                <span>Hô MỘT! trong 5 giây</span>
                <span>Ranked 4 người</span>
              </span>
            )}
          </div>
        </div>
        {game !== 'PICTIONARY' && mode === 'CASUAL' && (
          <Field id="hub-xu-stake" label="Mức Xu trận thường">
            <Select id="hub-xu-stake" value={xuStake} onChange={event => setXuStake(Number(event.target.value))}>
              <option value={0}>Tất cả</option>
              {XU_STAKE_PRESETS.map(value => <option key={value} value={value}>{formatCompactCoins(value)} Xu</option>)}
            </Select>
          </Field>
        )}
        {game !== 'CHESS' && <div className="hub-hero-actions">
          <Button
            busy={busy}
            disabled={!canStart}
            onClick={() => startQueue('CASUAL')}
            title={inRoom ? 'Hãy rời phòng hiện tại trước khi tìm trận mới.' : undefined}
          >
            <Search size={17} />
            Chơi ngay
          </Button>
          <Button variant="secondary" onClick={openCreateRoom}>
            <Plus size={17} />
            Tạo phòng
          </Button>
        </div>}
      </header>

      {!tabsInHeader && <HubTabs onSelect={() => setError('')} />}

      <section
        className={`hub-mode-panel ${chessCards ? 'chess-ranked-panel' : 'surface'}`}
        id="hub-panel"
        role="tabpanel"
        aria-labelledby={'hub-tab-' + mode}
      >
        {mode === 'CASUAL' && game === 'CHESS' && <ChessCasualLobby canStart={canStart} busy={busy} onQueue={clock => startQueue('CASUAL', false, clock)} onCreate={clock => setDialog({ kind: 'create', game: 'CHESS', visibility: 'PUBLIC', mode: 'CASUAL', clock, xuStake: xuStake || 200 })} onJoin={openJoinRoom} clockFilter={clockFilter} onClockFilterChange={setClockFilter} />}
        {mode === 'CASUAL' && (<>
          <div className={`hub-rooms ${game === 'CHESS' ? 'chess-casual-rooms' : ''}`} aria-labelledby="hub-rooms-title">
            <div className="section-heading">
              <h2 id="hub-rooms-title">Phòng chung</h2>
              {game !== 'CHESS' && <div className="hub-room-actions">
                <Button variant="secondary" onClick={openJoinRoom}>
                  <ScanLine size={17} />
                  Nhập mã
                </Button>
              </div>}
            </div>
            <div className="room-preview-list hub-room-list">
              <PublicRoomList
                rooms={gameRooms}
                connected={connected}
                connectionError={connectionError}
                limit={16}
                emptyMessage={'Chưa có phòng ' + meta.name + ' nào đang mở.'}
                onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })}
                onCreate={openCreateRoom}
              />
            </div>
          </div>
          {game === 'UNO' && (<>
            <section className="uno-hub-skin" aria-labelledby="uno-hub-skin-title">
              <img src="/skins/uno/neon/table/table-landscape.webp" alt="Bàn skin Neon Party của MỘT!" />
              <div>
                <span className="eyebrow uno-hub-eyebrow">Skin MỘT!</span>
                <h3 id="uno-hub-skin-title">Neon Party</h3>
                <p>Bàn neon, mặt sau bài và giao diện phát sáng cho ván MỘT! của bạn.</p>
                <Link className="btn secondary" to="/shop?game=UNO">Xem trong cửa hàng</Link>
              </div>
            </section>
            <section className="uno-hub-rank-strip" aria-labelledby="uno-hub-rank-strip-title">
              <div className="uno-hub-rank-strip-head">
                <h3 id="uno-hub-rank-strip-title">Leo bậc từ Tân Thủ đến Vô Song</h3>
                <Link to="/games/mot?mode=ranked">Đấu xếp hạng</Link>
              </div>
              <ol className="uno-hub-rank-chips">
                {UNO_RANKS.map((rank) => (
                  <li key={rank.key}><span className={`uno-rank-dot uno-rank-${rank.key}`} aria-hidden="true" />{rank.label}</li>
                ))}
              </ol>
            </section>
          </>)}
        </>)}

        {mode === 'RANKED' && game === 'CHESS' && <ChessRankedLobby
          pool={pool}
          onPoolChange={setPool}
          ratings={me.data?.chessRatings}
          legacyRating={rating?.rating}
          guest={isGuest}
          loading={!sessionReady || !account || (!isGuest && me.isLoading)}
          error={!isGuest && Boolean(me.error)}
          onRetry={() => void me.refetch()}
          canQueue={rankedAllowed}
          busy={busy}
          inRoom={inRoom}
          connected={connected}
          onQueue={() => startQueue('RANKED')}
        />}

        {mode === 'RANKED' && game !== 'CHESS' && (
          <div className="hub-ranked">
            {!sessionReady || !account ? (
              <Loading label="Đang tải tài khoản…" />
            ) : isGuest ? (
              <div className="hub-gate" role="status">
                <Trophy size={22} />
                <div>
                  <strong>Đăng nhập để đấu xếp hạng</strong>
                  <p className="muted">Lưu Elo và thứ hạng theo mùa.</p>
                </div>
                <Link className="btn secondary" to="/login">
                  <LogIn size={16} />
                  Đăng nhập
                </Link>
              </div>
            ) : (
              <div className="hub-rank-row">
                <div>
                  <small>Elo</small>
                  <strong>{rating?.rating ?? (game === 'UNO' ? 400 : 1000)}</strong>
                </div>
                {game === 'UNO' && (
                  <>
                    <div>
                      <small>Bậc</small>
                      <strong>{unoRank(rating?.rating ?? 400).label}</strong>
                    </div>
                    <div>
                      <small>Bậc tiếp theo</small>
                      <strong>{UNO_RANKS[UNO_RANKS.findIndex((rank) => rank.key === unoRank(rating?.rating ?? 400).key) + 1]?.label ?? 'Vô Song'}</strong>
                    </div>
                  </>
                )}
                <div>
                  <small>Đã chơi</small>
                  <strong>{rating?.played ?? 0} trận</strong>
                </div>
                <div>
                  <small>Thắng</small>
                  <strong>{rating?.wins ?? 0}</strong>
                </div>
              </div>
            )}
            {game === 'UNO' && (
              <section className="hub-uno-ranks" aria-labelledby="hub-uno-ranks-title">
                <h3 id="hub-uno-ranks-title">Bậc xếp hạng MỘT!</h3>
                <ol className="hub-uno-rank-list">
                  {UNO_RANKS.map((rank) => {
                    const current = unoRank(rating?.rating ?? 400).key === rank.key
                    return (
                      <li key={rank.key} className={current ? 'is-current' : ''} aria-current={current ? 'true' : undefined}>
                        <span className={`uno-rank-dot uno-rank-${rank.key}`} aria-hidden="true" />
                        <strong>{rank.label}</strong>
                        <span>{rank.name}</span>
                        <small>{rank.max === null ? `${rank.min}+ điểm` : `${rank.min}–${rank.max} điểm`}</small>
                      </li>
                    )
                  })}
                </ol>
                <p>Trận xếp hạng gồm 4 người. Điểm khởi tạo 400, thứ hạng cuối ván quyết định điểm lên hoặc xuống bậc.</p>
              </section>
            )}
            <div className="hub-mode-row">
              <p>Thắng thua đều thay đổi Elo.</p>
              <Button
                busy={busy}
                disabled={!rankedAllowed}
                onClick={() => startQueue('RANKED')}
                title={isGuest ? 'Đăng nhập để đấu xếp hạng.' : undefined}
              >
                <Trophy size={17} />
                Tìm trận xếp hạng
                <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        )}

        {mode === 'PARTY' && (
          <PartyCard
            party={party}
            loading={partyLoading}
            busy={partyBusy || busy}
            error={partyError}
            isHost={isPartyHost}
            connected={connected && sessionReady && !inRoom}
            onRefresh={refreshParty}
            onCreate={createParty}
            onJoin={joinParty}
            onLeave={leaveParty}
            onQueue={() => startQueue('CASUAL', true)}
          />
        )}
      </section>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
