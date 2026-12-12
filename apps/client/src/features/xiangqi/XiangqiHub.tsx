import { ArrowRight, Bot, Plus, ScanLine, Search, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { XIANGQI_VARIANTS, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { useAppStore } from '../../stores/app.store'
import { useApiQuery } from '../../hooks/useApiQuery'
import type { Player } from '../../services/api'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import PublicRoomList from '../lobby/components/PublicRoomList'
import { useParty } from '../friendship/hooks/useParty'
import { PartyCard } from '../game-hub/components/PartyCard'
import { hubModeFrom } from '../game-hub/components/HubTabs'
import { useTabsInHeader } from '../game-hub/context'
import { Button } from '../../components/ui/Button'
import { XiangqiRankBadge, XiangqiVariantPicker } from './XiangqiRank'
import { XiangqiBotPicker } from './XiangqiBotPicker'
import { XiangqiRankedLobby } from './XiangqiRankedLobby'
import { XiangqiHubTabs } from './XiangqiHubTabs'
import { enterRoom } from '../../lib/game-navigation'

export default function XiangqiHub() {
  const [params, setParams] = useSearchParams(), navigate = useNavigate(), action = useRoomActions()
  const { account, sessionReady, connected, connectionError, rooms, room } = useAppStore()
  const me = useApiQuery<Player>('me', '/me'), party = useParty(Boolean(account)), tabsInHeader = useTabsInHeader()
  const [botElo, setBotElo] = useState(1000)
  const mode = hubModeFrom(params.get('mode')), variant: XiangqiVariant = params.get('variant') === 'HIDDEN' ? 'HIDDEN' : 'OPEN'
  const canStart = Boolean(connected && sessionReady && account && !room)
  const publicRooms = rooms.filter(item => item.game === 'XIANGQI' && item.mode !== 'RANKED')
  const setVariant = (value: XiangqiVariant) => setParams(previous => { const next = new URLSearchParams(previous); next.set('variant', value); return next }, { replace: true })
  const queue = (ranked = false, withParty = false) => void action.run(async () => {
    const matchMode = ranked ? 'RANKED' : 'CASUAL'
    const result = await action.command<{ waiting: boolean; code?: string }>('matchmaking:join', { game: 'XIANGQI', mode: matchMode, variant, ...(withParty && party.party ? { partyCode: party.party.code } : {}) })
    if (result.waiting) useLobbyStore.getState().setQueue({ game: 'XIANGQI', mode: matchMode, variant, since: Date.now() })
    else if (result.code) { const matched = useAppStore.getState().room; if (matched?.code === result.code) enterRoom(navigate, matched) }
  })
  const create = () => useLobbyStore.getState().setDialog({ kind: 'create', game: 'XIANGQI', mode: 'CASUAL', variant, visibility: 'PUBLIC' })
  const practice = () => void action.run(async () => {
    await action.create({ game: 'XIANGQI', name: `${XIANGQI_VARIANTS[variant].label} · Luyện tập`, nickname: account?.displayName ?? 'Kỳ thủ', visibility: 'PRIVATE', settings: { mode: 'CASUAL', xiangqiVariant: variant } })
    const active = useAppStore.getState().room
    if (!active) throw new Error('Chưa tạo được phòng luyện tập.')
    await action.command('room:bot', { code: active.code, elo: botElo })
    await action.command('game:start', { code: active.code })
  })
  return <section className="game-hub-page xq-hub">
    {room && <Link className="resume-banner" to={'/rooms/' + room.code}><span>Bạn đang ở phòng · {room.name}</span><span>Quay lại ván <ArrowRight size={16} /></span></Link>}
    <header className="game-hub-head">
      <div className="game-hub-title"><span className="game-hub-thumb xq-hub-thumb" aria-hidden="true"><span>帥</span></span><div><h1>Cờ tướng</h1><span className="hub-meta"><UsersRound size={15} />2 người chơi</span></div></div>
    </header>
    {!tabsInHeader && <XiangqiHubTabs />}
    <section id="hub-panel" className={`xq-hub-panel xq-hub-panel-${mode.toLowerCase()}`} role="tabpanel" aria-labelledby={'hub-tab-' + mode}>
      {mode === 'CASUAL' && <div className="xq-casual-layout">
        <section className="xq-hub-card xq-casual-play" aria-labelledby="xq-play-title">
          <div className="xq-choice-heading"><span className="xq-choice-icon" aria-hidden="true"><UsersRound size={22} /></span><div><h2 id="xq-play-title">Đấu với người</h2><p>Tìm đối thủ hoặc rủ bạn cùng chơi.</p></div></div>
          <div className="xq-casual-controls"><XiangqiVariantPicker value={variant} onChange={setVariant} id="hub-xiangqi-variant" /><Button busy={action.busy} disabled={!canStart} onClick={() => queue()}><Search size={17} />Chơi ngay<ArrowRight size={16} /></Button></div>
          <div className="xq-casual-room-actions"><Button variant="secondary" onClick={create}><Plus size={17} />Tạo phòng</Button><Button variant="secondary" onClick={() => useLobbyStore.getState().setDialog({ kind: 'join' })}><ScanLine size={17} />Nhập mã</Button></div>
          {room && <p className="xq-hub-hint">Rời phòng hiện tại để tìm trận mới.</p>}
        </section>
        <section className="xq-hub-card xq-casual-practice" aria-labelledby="xq-practice-title">
          <div className="xq-choice-heading"><span className="xq-choice-icon" aria-hidden="true"><Bot size={22} /></span><div><h2 id="xq-practice-title">Đấu với máy</h2><p>Luyện tập {XIANGQI_VARIANTS[variant].label.toLocaleLowerCase('vi')} theo trình độ.</p></div></div>
          <div className="xq-casual-controls"><XiangqiBotPicker value={botElo} onChange={setBotElo} /><Button busy={action.busy} disabled={!canStart} onClick={practice}><Bot size={17} />Đấu AI<ArrowRight size={16} /></Button></div>
          <div className="xq-practice-level"><XiangqiRankBadge rating={botElo} /><p className="xq-hub-hint">Luyện tập không thay đổi thứ hạng.</p></div>
        </section>
        <section className="xq-hub-card xq-public-rooms" aria-labelledby="xq-rooms-title">
          <div className="section-heading"><h2 id="xq-rooms-title">Phòng chung</h2><span className="xq-hub-hint">{publicRooms.length} phòng</span></div>
          <div className="room-preview-list hub-room-list"><PublicRoomList rooms={publicRooms} connected={connected} connectionError={connectionError} limit={8} emptyMessage="Chưa có phòng Cờ tướng nào đang mở." onJoinRoom={(code, password) => useLobbyStore.getState().setDialog({ kind: 'join', code, password })} /></div>
        </section>
      </div>}
      {mode === 'RANKED' && <XiangqiRankedLobby variant={variant} onVariantChange={setVariant} ratings={me.data?.xiangqiRatings} guest={Boolean(account?.isGuest)} loading={!sessionReady || !account || (!account.isGuest && me.isLoading)} error={Boolean(me.error && !account?.isGuest)} onRetry={() => void me.refetch()} canQueue={canStart} busy={action.busy} inRoom={Boolean(room)} connected={connected} onQueue={() => queue(true)} />}
      {mode === 'PARTY' && <section className="xq-hub-card xq-party"><div className="xq-party-variant"><XiangqiVariantPicker value={variant} onChange={setVariant} id="party-xiangqi-variant" /></div><PartyCard party={party.party} loading={party.loading} busy={party.busy || action.busy} error={party.error} isHost={party.party?.hostId === account?.id} connected={canStart} onRefresh={party.refresh} onCreate={party.create} onJoin={party.join} onLeave={party.leave} onQueue={() => queue(false, true)} /></section>}
    </section>
    {action.error && <p role="alert" className="field-error">{action.error}</p>}
  </section>
}
