import {
  Ban, Check, DoorOpen, Flag, Mail, MoreHorizontal, Search, Send, ShieldOff,
  UserCheck, UserPlus, UserX, UsersRound, Wifi, X
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { EmptyState, ErrorState } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Modal } from '../../../components/ui/Modal'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { platformApi, type Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import { friendshipService, type FriendshipAction } from '../services/friendship.service'
import type { Friend } from '../types'
import PartyPanel from './PartyPanel'

type Tab = 'friends' | 'requests' | 'sent' | 'blocked'
type FriendWithPlayer = Friend & { player: Player }

const TABS: Array<{ key: Tab; label: string; icon: typeof UsersRound }> = [
  { key: 'friends', label: 'Bạn bè', icon: UsersRound },
  { key: 'requests', label: 'Lời mời', icon: Mail },
  { key: 'sent', label: 'Đã gửi', icon: Send },
  { key: 'blocked', label: 'Đã chặn', icon: Ban }
]
const PRESENCE: Record<string, { label: string; tone: 'online' | 'playing' | 'offline' }> = {
  ONLINE: { label: 'Đang online', tone: 'online' },
  IN_GAME: { label: 'Đang trong ván', tone: 'playing' },
  OFFLINE: { label: 'Ngoại tuyến', tone: 'offline' },
  HIDDEN: { label: 'Bạn bè', tone: 'offline' }
}
const GAME_LABEL: Record<string, string> = {
  CHESS: 'Cờ vua', XIANGQI: 'Cờ tướng', CARO: 'Caro', PICTIONARY: 'Vẽ đoán chữ'
}
const actionKey = (item: Friend, action: string) => item.id + ':' + action
const isFriendWithPlayer = (item: Friend): item is FriendWithPlayer => Boolean(item.player)
const presenceOf = (player: Player) => PRESENCE[player.status ?? 'OFFLINE'] ?? PRESENCE.OFFLINE

function RelationActions(props: {
  relation?: Friend
  createKey: string
  me: string
  busy: boolean
  busyKey: string
  canInvite: boolean
  onSend: () => void
  onInvite: () => void
  onAction: (action: FriendshipAction) => void
}) {
  const { relation } = props
  if (!relation) {
    return <Button variant="secondary" busy={props.busyKey === props.createKey} disabled={props.busy} onClick={props.onSend}>
      <UserPlus size={16} aria-hidden="true" />Kết bạn
    </Button>
  }
  const key = (action: string) => actionKey(relation, action)
  if (relation.status === 'PENDING' && relation.requesterId === props.me) {
    return <>
      <span className="fr-chip is-sent"><Send size={12} aria-hidden="true" />Đã gửi</span>
      <Button
        variant="ghost"
        busy={props.busyKey === key('REMOVE')}
        disabled={props.busy}
        title="Hủy lời mời kết bạn đã gửi"
        onClick={() => props.onAction('REMOVE')}
      ><X size={15} aria-hidden="true" />Hủy lời mời</Button>
    </>
  }
  if (relation.status === 'PENDING') {
    return <>
      <Button
        busy={props.busyKey === key('ACCEPT')}
        disabled={props.busy}
        onClick={() => props.onAction('ACCEPT')}
      ><Check size={16} aria-hidden="true" />Chấp nhận</Button>
      <Button
        variant="ghost"
        busy={props.busyKey === key('DECLINE')}
        disabled={props.busy}
        onClick={() => props.onAction('DECLINE')}
      >Từ chối</Button>
    </>
  }
  if (relation.status === 'BLOCKED') {
    return <Button
      variant="secondary"
      busy={props.busyKey === key('REMOVE')}
      disabled={props.busy}
      onClick={() => props.onAction('REMOVE')}
    ><ShieldOff size={16} aria-hidden="true" />Bỏ chặn</Button>
  }
  return <Button
    variant="secondary"
    busy={props.busyKey === key('INVITE')}
    disabled={props.busy || !props.canInvite}
    title={props.canInvite ? undefined : 'Vào một phòng trước để mời bạn chơi'}
    onClick={props.onInvite}
  ><Mail size={15} aria-hidden="true" />Mời chơi</Button>
}

function RowMenu(props: {
  name: string
  status: Friend['status']
  busy: boolean
  onBlock: () => void
  onDrop: () => void
}) {
  const close = (event: React.MouseEvent<HTMLButtonElement>) =>
    event.currentTarget.closest('details')?.removeAttribute('open')
  return <details className="fr-menu">
    <summary aria-label={'Thao tác khác với ' + props.name} title="Thao tác khác">
      <MoreHorizontal size={16} aria-hidden="true" />
    </summary>
    <div>
      <button type="button" disabled={props.busy} onClick={(event) => { close(event); props.onBlock() }}>
        <Ban size={15} aria-hidden="true" />Chặn người chơi
      </button>
      {props.status === 'ACCEPTED' && <button type="button" disabled={props.busy} onClick={(event) => { close(event); props.onDrop() }}>
        <UserX size={15} aria-hidden="true" />Xóa bạn
      </button>}
    </div>
  </details>
}

function PersonRow(props: {
  item: FriendWithPlayer
  me: string
  context: 'list' | 'search'
  busy: boolean
  busyKey: string
  canInvite: boolean
  onOpenProfile: (player: Player) => void
  onSend: () => void
  onInvite: () => void
  onAction: (action: FriendshipAction) => void
  onBlock: () => void
  onDrop: () => void
}) {
  const { item } = props, player = item.player, presence = presenceOf(player)
  const incoming = item.status === 'PENDING' && item.requesterId !== props.me
  return <li className={`fr-person is-${item.status.toLowerCase()}`}>
    <span className="fr-avatar">
      <Avatar name={player.displayName} src={player.avatarUrl} />
      {item.status !== 'BLOCKED' && presence.tone !== 'offline' &&
        <i className={`fr-presence is-${presence.tone}`} aria-hidden="true" />}
    </span>
    <div className="fr-identity">
      <button type="button" className="fr-name" onClick={() => props.onOpenProfile(player)}>
        {player.displayName}
      </button>
      <span className="fr-meta">
        {player.username && <span className="fr-handle">@{player.username}</span>}
        {item.status === 'BLOCKED'
          ? <span className="fr-chip is-blocked"><Ban size={12} aria-hidden="true" />Đã chặn</span>
          : <span className={`fr-chip is-${presence.tone}`}>
            <i className="fr-dot" aria-hidden="true" />{presence.label}
          </span>}
        {incoming && <span className="fr-chip is-incoming"><UserPlus size={12} aria-hidden="true" />Muốn kết bạn</span>}
        {props.context === 'search' && item.status === 'ACCEPTED' &&
          <span className="fr-chip is-friend"><UserCheck size={12} aria-hidden="true" />Bạn bè</span>}
      </span>
    </div>
    <div className="fr-actions">
      <RelationActions
        relation={item}
        createKey={'create:' + player.id}
        me={props.me}
        busy={props.busy}
        busyKey={props.busyKey}
        canInvite={props.canInvite}
        onSend={props.onSend}
        onInvite={props.onInvite}
        onAction={props.onAction}
      />
      {item.status !== 'BLOCKED' &&
        <RowMenu
          name={player.displayName}
          status={item.status}
          busy={props.busy}
          onBlock={props.onBlock}
          onDrop={props.onDrop}
        />}
    </div>
  </li>
}

function ListSkeleton({ label }: { label: string }) {
  return <div className="fr-skeleton-wrap">
    <span className="sr-only" role="status">{label}</span>
    <ul className="fr-list" aria-hidden="true">
      {[0, 1, 2, 3].map((index) => <li className="fr-person is-skeleton" key={index}>
        <span className="fr-skeleton-avatar" />
        <div className="fr-identity">
          <span className="fr-skeleton-line is-wide" />
          <span className="fr-skeleton-line" />
        </div>
      </li>)}
    </ul>
  </div>
}

export default function FriendsPage() {
  const account = useAppStore((state) => state.account),
    room = useAppStore((state) => state.room)
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const tab: Tab = TABS.some((item) => item.key === requested) ? requested as Tab : 'friends'
  const selectTab = (next: Tab) => {
    const nextParams = new URLSearchParams(params)
    nextParams.set('tab', next)
    setParams(nextParams, { replace: true })
  }
  const [query, setQuery] = useState(''),
    [search, setSearch] = useState(''),
    [profile, setProfile] = useState<Player | null>(null),
    [busyKey, setBusyKey] = useState('')
  const searchField = useRef<HTMLInputElement>(null)
  const friends = useApiQuery<Friend[]>('friends', '/friends', true, 20000),
    results = useApiQuery<Player[]>(
      'player-search',
      '/players?query=' + encodeURIComponent(search),
      search.length > 1
    )
  const dialog = useDialog(),
    { command } = useRoomActions()
  const me = account?.id ?? ''
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['friends'] })

  const groups = useMemo(() => {
    const all = friends.data ?? [], people = all.filter(isFriendWithPlayer)
    const rank = (status?: string) => status === 'IN_GAME' ? 0 : status === 'ONLINE' ? 1 : 2
    const byName = (left: FriendWithPlayer, right: FriendWithPlayer) =>
      left.player.displayName.localeCompare(right.player.displayName, 'vi')
    return {
      friends: people.filter((item) => item.status === 'ACCEPTED').sort((left, right) =>
        rank(left.player.status) - rank(right.player.status) || byName(left, right)),
      requests: people.filter((item) => item.status === 'PENDING' && item.requesterId !== me).sort(byName),
      sent: people.filter((item) => item.status === 'PENDING' && item.requesterId === me).sort(byName),
      blocked: people.filter((item) => item.status === 'BLOCKED').sort(byName)
    }
  }, [friends.data, me])
  const online = groups.friends.filter((item) =>
    ['ONLINE', 'IN_GAME'].includes(item.player.status ?? '')).length
  const relations = useMemo(() => {
    const map = new Map<string, Friend>()
    for (const item of friends.data ?? []) if (item.player) map.set(item.player.id, item)
    return map
  }, [friends.data])
  const counts: Record<Tab, number> = {
    friends: groups.friends.length,
    requests: groups.requests.length,
    sent: groups.sent.length,
    blocked: groups.blocked.length
  }

  const act = async (key: string, work: () => Promise<void>, message?: string) => {
    setBusyKey(key)
    try {
      await work()
      await refresh()
      if (message) toast(message)
    } catch (failure) {
      toast(failure instanceof Error ? failure.message : 'Không xử lý được yêu cầu.', 'error')
    } finally {
      setBusyKey('')
    }
  }
  const busy = Boolean(busyKey)
  const send = (player: Player) => act('create:' + player.id, async () => {
    await friendshipService.request(player.id)
  }, 'Đã gửi lời mời kết bạn tới ' + player.displayName + '.')
  const respond = (item: Friend, action: FriendshipAction, message?: string) =>
    act(actionKey(item, action), async () => {
      await friendshipService.respond(item.id, action)
    }, message)
  const cancelRequest = (item: Friend) => act(actionKey(item, 'REMOVE'), async () => {
    await friendshipService.cancelRequest(item.id)
  }, 'Đã hủy lời mời kết bạn.')
  const block = async (item: Friend, player: Player) => {
    if (!(await dialog.confirm('Chặn ' + player.displayName + '? Hai bạn sẽ không thấy nhau trong danh sách.'))) return
    await respond(item, 'BLOCK', 'Đã chặn ' + player.displayName + '.')
  }
  const unblock = (item: Friend, player: Player) =>
    void respond(item, 'REMOVE', 'Đã bỏ chặn ' + player.displayName + '.')
  const drop = async (item: Friend, player: Player) => {
    if (item.status === 'PENDING') return void cancelRequest(item)
    if (!(await dialog.confirm('Xóa bạn với ' + player.displayName + '?'))) return
    await respond(item, 'REMOVE', 'Đã xóa bạn.')
  }
  const invite = (item: Friend, player: Player) => {
    if (!room) return
    void act(actionKey(item, 'INVITE'), async () => {
      await command('room:invite', { code: room.code, targetId: player.id })
    }, 'Đã gửi lời mời vào phòng cho ' + player.displayName + '.')
  }
  const openProfile = async (player: Player) => {
    try {
      setProfile(await platformApi<Player>('/players/' + player.id))
    } catch (failure) {
      toast(failure instanceof Error ? failure.message : 'Không tải được hồ sơ.', 'error')
    }
  }
  const inspect = (item: FriendWithPlayer, action: FriendshipAction) => {
    if (action === 'ACCEPT') return void respond(item, action, 'Đã kết bạn!')
    if (action === 'DECLINE') return void respond(item, action, 'Đã từ chối lời mời.')
    if (item.status === 'PENDING') return void cancelRequest(item)
    if (item.status === 'BLOCKED') return unblock(item, item.player)
    return void drop(item, item.player)
  }
  const focusSearch = () => {
    selectTab('friends')
    searchField.current?.focus()
  }

  if (!account || account.isGuest) {
    return <section className="fr-page">
      <div className="surface fr-guest">
        <span className="fr-guest-icon"><UserPlus size={22} aria-hidden="true" /></span>
        <h1>Bạn bè &amp; đồng đội</h1>
        <p>Đăng nhập để kết bạn, nhận lời mời và lập party cùng bạn chơi.</p>
        <Link className="btn primary" to="/login?next=%2Ffriends">Đăng nhập</Link>
      </div>
    </section>
  }

  const renderRow = (item: FriendWithPlayer, context: 'list' | 'search') => <PersonRow
    key={item.id}
    item={item}
    me={me}
    context={context}
    busy={busy}
    busyKey={busyKey}
    canInvite={Boolean(room)}
    onOpenProfile={(player) => void openProfile(player)}
    onSend={() => void send(item.player)}
    onInvite={() => invite(item, item.player)}
    onAction={(action) => inspect(item, action)}
    onBlock={() => void block(item, item.player)}
    onDrop={() => void drop(item, item.player)}
  />

  const current = groups[tab]
  const searchPlayers = (results.data ?? []).filter((player) => player.id !== account.id)

  return <section className="fr-page">
    <header className="fr-hero">
      <div className="fr-hero-copy">
        <span className="eyebrow">CÙNG CHƠI</span>
        <h1>Bạn bè &amp; đồng đội</h1>
        <p>Kết bạn để rủ nhau vào bàn, lập party và leo hạng cùng nhau.</p>
        <p className="fr-hero-note">
          <DoorOpen size={14} aria-hidden="true" />
          {room
            ? <>Đang ở phòng <strong>{room.code}</strong> — bấm “Mời chơi” để rủ bạn.</>
            : 'Vào một phòng để mời bạn chơi cùng.'}
        </p>
      </div>
      <div className="fr-hero-stats">
        <article className="fr-stat" aria-label={`${counts.friends} bạn bè`}>
          <span><UsersRound size={13} aria-hidden="true" />Bạn bè</span>
          <strong>{friends.isPending ? '—' : counts.friends}</strong>
        </article>
        <article className="fr-stat is-accent" aria-label={`${counts.requests} lời mời đang chờ`}>
          <span><Mail size={13} aria-hidden="true" />Lời mời</span>
          <strong>{friends.isPending ? '—' : counts.requests}</strong>
        </article>
        <article className="fr-stat is-online" aria-label={`${online} bạn đang online`}>
          <span><Wifi size={13} aria-hidden="true" />Đang online</span>
          <strong>{friends.isPending ? '—' : online}</strong>
        </article>
      </div>
    </header>

    <section className="surface fr-search" aria-labelledby="fr-search-title">
      <div className="fr-search-head">
        <div>
          <h2 id="fr-search-title">Tìm người chơi</h2>
          <p>Nhập đúng username để gửi lời mời kết bạn.</p>
        </div>
        {search && <button type="button" className="fr-search-close" onClick={() => {
          setSearch('')
          setQuery('')
          searchField.current?.focus()
        }}><X size={14} aria-hidden="true" />Đóng kết quả</button>}
      </div>
      <form
        className="fr-search-form"
        onSubmit={(event) => {
          event.preventDefault()
          setSearch(query.trim())
        }}
      >
        <span className="fr-search-icon" aria-hidden="true"><Search size={18} /></span>
        <label className="sr-only" htmlFor="friend-search">Tìm người chơi theo username</label>
        <input
          id="friend-search"
          ref={searchField}
          className="input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="username của bạn chơi…"
          minLength={2}
          autoComplete="off"
        />
        <Button type="submit" busy={busyKey === 'search'} disabled={query.trim().length < 2}>
          <Search size={16} aria-hidden="true" />Tìm
        </Button>
      </form>
      {search && <div className="fr-search-results">
        <p className="fr-search-summary" aria-live="polite">
          Kết quả cho <strong>“{search}”</strong>
        </p>
        {results.isPending
          ? <ListSkeleton label="Đang tìm người chơi…" />
          : results.error
            ? <ErrorState message={results.error.message} retry={() => void results.refetch()} />
            : !searchPlayers.length
              ? <EmptyState
                title="Chưa tìm thấy người chơi"
                description="Kiểm tra lại username, người chơi cần có tài khoản (không phải khách)."
              />
              : <ul className="fr-list fr-search-list">
                {searchPlayers.map((player) => {
                  const relation = relations.get(player.id), presence = presenceOf(player)
                  return <li className="fr-person" key={player.id}>
                    <span className="fr-avatar">
                      <Avatar name={player.displayName} src={player.avatarUrl} />
                      {presence.tone !== 'offline' &&
                        <i className={`fr-presence is-${presence.tone}`} aria-hidden="true" />}
                    </span>
                    <div className="fr-identity">
                      <button type="button" className="fr-name" onClick={() => void openProfile(player)}>
                        {player.displayName}
                      </button>
                      <span className="fr-meta">
                        {player.username && <span className="fr-handle">@{player.username}</span>}
                        <span className={`fr-chip is-${presence.tone}`}>
                          <i className="fr-dot" aria-hidden="true" />{presence.label}
                        </span>
                        {relation?.status === 'ACCEPTED' &&
                          <span className="fr-chip is-friend"><UserCheck size={12} aria-hidden="true" />Bạn bè</span>}
                        {relation?.status === 'BLOCKED' &&
                          <span className="fr-chip is-blocked"><Ban size={12} aria-hidden="true" />Đã chặn</span>}
                        {relation?.status === 'PENDING' && relation.requesterId !== me &&
                          <span className="fr-chip is-incoming"><UserPlus size={12} aria-hidden="true" />Muốn kết bạn</span>}
                      </span>
                    </div>
                    <div className="fr-actions">
                      <RelationActions
                        relation={relation}
                        createKey={'create:' + player.id}
                        me={me}
                        busy={busy}
                        busyKey={busyKey}
                        canInvite={Boolean(room)}
                        onSend={() => void send(player)}
                        onInvite={() => relation && invite(relation, player)}
                        onAction={(action) => {
                          if (!relation) return
                          if (action === 'ACCEPT') void respond(relation, action, 'Đã kết bạn!')
                          else if (action === 'DECLINE') void respond(relation, action, 'Đã từ chối lời mời.')
                          else if (relation.status === 'PENDING') void cancelRequest(relation)
                          else if (relation.status === 'BLOCKED') unblock(relation, player)
                          else void drop(relation, player)
                        }}
                      />
                    </div>
                  </li>
                })}
              </ul>}
      </div>}
    </section>

    <div className="fr-layout">
      <section className="surface fr-main" aria-labelledby="fr-list-title">
        <div className="fr-main-head">
          <div>
            <h2 id="fr-list-title">Danh sách của bạn</h2>
            <p>{counts.friends} bạn bè · {online} đang online</p>
          </div>
          {counts.requests > 0 && <button type="button" className="fr-inbox-banner" onClick={() => selectTab('requests')}>
            <Mail size={15} aria-hidden="true" />
            <span>{counts.requests} lời mời đang chờ bạn phản hồi</span>
          </button>}
        </div>

        <div className="segmented-tabs fr-tabs" role="tablist" aria-label="Danh sách bạn bè">
          {TABS.map(({ key, label, icon: Icon }) => <button
            key={key}
            type="button"
            role="tab"
            id={`fr-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`fr-panel-${key}`}
            className={tab === key ? 'active' : ''}
            onClick={() => selectTab(key)}
          ><Icon size={15} aria-hidden="true" />{label}
            {counts[key] > 0 && <span className="fr-tab-count">{counts[key]}</span>}
          </button>)}
        </div>

        <div role="tabpanel" id={`fr-panel-${tab}`} aria-labelledby={`fr-tab-${tab}`} className="fr-panel">
          {friends.isPending
            ? <ListSkeleton label="Đang tải danh sách bạn bè…" />
            : friends.error
              ? <ErrorState message={friends.error.message} retry={() => void friends.refetch()} />
              : !current.length
                ? <div className="fr-empty">
                  <EmptyState
                    title={tab === 'friends' ? 'Chưa có người bạn nào'
                      : tab === 'requests' ? 'Không có lời mời nào'
                        : tab === 'sent' ? 'Bạn chưa gửi lời mời nào'
                          : 'Danh sách chặn đang trống'}
                    description={tab === 'friends'
                      ? 'Tìm username ở ô phía trên để gửi lời mời kết bạn đầu tiên.'
                      : tab === 'requests'
                        ? 'Khi ai đó muốn kết bạn, lời mời sẽ xuất hiện ở đây để bạn chấp nhận hoặc từ chối.'
                        : tab === 'sent'
                          ? 'Lời mời bạn đã gửi nằm ở đây; bạn có thể hủy bất cứ lúc nào.'
                          : 'Người chơi bạn chặn sẽ không thể gửi lời mời hay mời bạn vào phòng.'}
                  />
                  {(tab === 'friends' || tab === 'sent') && <Button variant="secondary" onClick={focusSearch}>
                    {tab === 'friends'
                      ? <><Search size={16} aria-hidden="true" />Tìm người chơi</>
                      : <><UserPlus size={16} aria-hidden="true" />Gửi lời mời mới</>}
                  </Button>}
                </div>
                : <ul className="fr-list">{current.map((item) => renderRow(item, 'list'))}</ul>}
        </div>
      </section>

      <aside className="fr-aside">
        <PartyPanel />
        {room && <Link className="fr-room-link" to={'/rooms/' + room.code}>
          <DoorOpen size={15} aria-hidden="true" />Về phòng {room.code}
        </Link>}
      </aside>
    </div>

    <Modal
      open={Boolean(profile)}
      title={profile?.displayName ?? 'Hồ sơ'}
      description={profile?.username ? '@' + profile.username : undefined}
      onClose={() => setProfile(null)}
    >
      {profile && <div className="fr-profile">
        <header className="fr-profile-head">
          <Avatar name={profile.displayName} src={profile.avatarUrl} />
          <div>
            <h3>{profile.displayName}</h3>
            <span className={`fr-chip is-${presenceOf(profile).tone}`}>
              <i className="fr-dot" aria-hidden="true" />{presenceOf(profile).label}
            </span>
          </div>
        </header>
        {profile.ratings?.length
          ? <ul className="fr-profile-ratings">
            {profile.ratings.map((rating) => {
              const rate = rating.played ? Math.round((rating.wins / rating.played) * 100) : 0
              return <li key={rating.game}>
                <span className="fr-profile-game">{GAME_LABEL[rating.game] ?? rating.game}</span>
                <strong>{rating.rating}<small> Elo</small></strong>
                <span className="fr-profile-record">
                  {rating.wins}/{rating.played} thắng
                  <span className="fr-profile-bar" aria-hidden="true"><i style={{ width: rate + '%' }} /></span>
                </span>
              </li>
            })}
          </ul>
          : <p className="fr-profile-empty">Người chơi chưa có trận xếp hạng nào.</p>}
        <div className="fr-profile-actions">
          <Button
            variant="secondary"
            onClick={() => void (async () => {
              const reason = await dialog.prompt('Lý do báo cáo người chơi', 5)
              if (!reason) return
              try {
                await platformApi('/reports', { targetId: profile.id, reason })
                toast('Đã gửi báo cáo.')
              } catch (failure) {
                toast(failure instanceof Error ? failure.message : 'Không gửi được báo cáo.', 'error')
              }
            })()}
          ><Flag size={15} aria-hidden="true" />Báo cáo người chơi</Button>
          <Button variant="ghost" onClick={() => setProfile(null)}>Đóng</Button>
        </div>
      </div>}
    </Modal>
  </section>
}
