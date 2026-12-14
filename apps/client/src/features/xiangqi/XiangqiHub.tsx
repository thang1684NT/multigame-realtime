import { useEffect } from 'react'
import { ArrowRight, UsersRound } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { XiangqiCasualClock, XiangqiVariant } from '@multigame/contracts/xiangqi'
import { useAppStore } from '../../stores/app.store'
import { useApiQuery } from '../../hooks/useApiQuery'
import type { Player } from '../../services/api'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import { useParty } from '../friendship/hooks/useParty'
import { PartyCard } from '../game-hub/components/PartyCard'
import { hubModeFrom } from '../game-hub/components/HubTabs'
import { useTabsInHeader } from '../game-hub/context'
import { XiangqiVariantPicker } from './XiangqiRank'
import { XiangqiRankedLobby } from './XiangqiRankedLobby'
import { XiangqiHubTabs } from './XiangqiHubTabs'
import { enterRoom } from '../../lib/game-navigation'
import { XiangqiCasualLobby } from './XiangqiCasualLobby'

export default function XiangqiHub() {
  // This hub is designed to fit the viewport; hide the page scrollbar while on it (wheel/touch still scrolls).
  useEffect(() => {
    document.documentElement.classList.add('route-hide-scrollbar')
    return () => document.documentElement.classList.remove('route-hide-scrollbar')
  }, [])
  const [params, setParams] = useSearchParams(), navigate = useNavigate(), action = useRoomActions()
  const { account, sessionReady, connected, room } = useAppStore()
  const me = useApiQuery<Player>('me', '/me'), party = useParty(Boolean(account)), tabsInHeader = useTabsInHeader()
  const mode = hubModeFrom(params.get('mode')), variant: XiangqiVariant = params.get('variant') === 'HIDDEN' ? 'HIDDEN' : 'OPEN'
  const canStart = Boolean(connected && sessionReady && account && !room)
  const setVariant = (value: XiangqiVariant) => setParams(previous => { const next = new URLSearchParams(previous); next.set('variant', value); return next }, { replace: true })
  const queue = (ranked = false, withParty = false, clock?: XiangqiCasualClock, xuStake?: number) => void action.run(async () => {
    const matchMode = ranked ? 'RANKED' : 'CASUAL'
    const result = await action.command<{ waiting: boolean; code?: string }>('matchmaking:join', { game: 'XIANGQI', mode: matchMode, variant, ...(clock ? { clock } : {}), ...(matchMode === 'CASUAL' ? { xuStake: xuStake ?? 200 } : {}), ...(withParty && party.party ? { partyCode: party.party.code } : {}) })
    if (result.waiting) useLobbyStore.getState().setQueue({ game: 'XIANGQI', mode: matchMode, variant, ...(clock ? { clock } : {}), ...(matchMode === 'CASUAL' ? { xuStake: xuStake ?? 200 } : {}), since: Date.now() })
    else if (result.code) { const matched = useAppStore.getState().room; if (matched?.code === result.code) enterRoom(navigate, matched) }
  })
  return <section className={`game-hub-page xq-hub ${mode === 'CASUAL' ? 'xq-casual-page' : ''}`}>
    {room && <Link className="resume-banner" to={'/rooms/' + room.code}><span>Bạn đang ở phòng · {room.name}</span><span>Quay lại ván <ArrowRight size={16} /></span></Link>}
    <header className="game-hub-head">
      <div className="game-hub-title"><span className="game-hub-thumb xq-hub-thumb" aria-hidden="true"><span>帥</span></span><div><h1>Cờ tướng</h1><span className="hub-meta"><UsersRound size={15} />2 người chơi</span></div></div>
    </header>
    {!tabsInHeader && <XiangqiHubTabs />}
    <section id="hub-panel" className={`xq-hub-panel xq-hub-panel-${mode.toLowerCase()}`} role="tabpanel" aria-labelledby={'hub-tab-' + mode}>
      {mode === 'CASUAL' && <XiangqiCasualLobby canStart={canStart} busy={action.busy} variant={variant} onVariantChange={setVariant} onQueue={(clock, xuStake) => queue(false, false, clock, xuStake)} />}
      {mode === 'RANKED' && <XiangqiRankedLobby variant={variant} onVariantChange={setVariant} ratings={me.data?.xiangqiRatings} guest={Boolean(account?.isGuest)} loading={!sessionReady || !account || (!account.isGuest && me.isLoading)} error={Boolean(me.error && !account?.isGuest)} onRetry={() => void me.refetch()} canQueue={canStart} busy={action.busy} inRoom={Boolean(room)} connected={connected} onQueue={() => queue(true)} />}
      {mode === 'PARTY' && <section className="xq-hub-card xq-party"><div className="xq-party-variant"><XiangqiVariantPicker value={variant} onChange={setVariant} id="party-xiangqi-variant" /></div><PartyCard party={party.party} loading={party.loading} busy={party.busy || action.busy} error={party.error} isHost={party.party?.hostId === account?.id} connected={canStart} onRefresh={party.refresh} onCreate={party.create} onJoin={party.join} onLeave={party.leave} onQueue={() => queue(false, true)} /></section>}
    </section>
    {action.error && <p role="alert" className="field-error">{action.error}</p>}
  </section>
}
