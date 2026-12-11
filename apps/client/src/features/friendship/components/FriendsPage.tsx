import { ArrowRight, Ban, Mail, Search, UserCheck, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Input } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { useAction } from '../../../hooks/useAction'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { platformApi, type Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import { friendshipService } from '../services/friendship.service'
import type { Friend } from '../types'
import PartyPanel from './PartyPanel'
export default function FriendsPage() {
  const [query, setQuery] = useState(''),
    [search, setSearch] = useState(''),
    [tab, setTab] = useState('friends'),
    [profile, setProfile] = useState<Player | null>(null)
  const account = useAppStore((state) => state.account),
    room = useAppStore((state) => state.room),
    friends = useApiQuery<Friend[]>('friends', '/friends', true, 20000),
    results = useApiQuery<Player[]>(
      'player-search',
      '/players?query=' + encodeURIComponent(search),
      search.length > 1
    )
  const { busy, run } = useAction(),
    { command } = useRoomActions(),
    dialog = useDialog()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['friends'] })
  const filtered =
    friends.data?.filter((item) =>
      tab === 'requests'
        ? item.status === 'PENDING'
        : tab === 'blocked'
          ? item.status === 'BLOCKED'
          : item.status === 'ACCEPTED'
    ) ?? []
  const requests =
    friends.data?.filter((item) => item.status === 'PENDING' && item.requesterId !== account?.id)
      .length ?? 0
  return (
    <>
      <PageHeading
        eyebrow="CÙNG CHƠI"
        title="Bạn bè & đồng đội"
        description="Một lời mời. Thêm một cuộc vui."
      />
      <div className="social-layout">
        <section className="surface social-main">
          <form
            className="search-form"
            onSubmit={(event) => {
              event.preventDefault()
              setSearch(query.trim())
            }}
          >
            <Search size={19} />
            <label className="sr-only" htmlFor="friend-search">
              Tìm người chơi theo username
            </label>
            <Input
              id="friend-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm username của bạn…"
              minLength={2}
            />
            <Button type="submit" busy={busy}>
              Tìm
            </Button>
          </form>
          {search && (
            <section className="search-results">
              <div className="section-heading">
                <h2>Kết quả tìm kiếm</h2>
                <button
                  className="text-link"
                  onClick={() => {
                    setSearch('')
                    setQuery('')
                  }}
                >
                  Đóng
                </button>
              </div>
              {results.isLoading ? (
                <Loading />
              ) : results.error ? (
                <ErrorState message={results.error.message} />
              ) : results.data?.filter((player) => player.id !== account?.id).length ? (
                results.data
                  .filter((player) => player.id !== account?.id)
                  .map((player) => (
                    <div className="person-row" key={player.id}>
                      <Avatar name={player.displayName} src={player.avatarUrl} />
                      <div className="person-name">
                        <strong>{player.displayName}</strong>
                        <small>@{player.username}</small>
                      </div>
                      <Button
                        variant="secondary"
                        busy={busy}
                        onClick={() =>
                          void run(async () => {
                            await friendshipService.request(player.id)
                            await refresh()
                            toast('Đã gửi lời mời kết bạn.')
                          })
                        }
                      >
                        <UserPlus size={17} />
                        Kết bạn
                      </Button>
                    </div>
                  ))
              ) : (
                <EmptyState
                  title="Chưa tìm thấy người chơi"
                  description="Thử lại với username khác."
                />
              )}
            </section>
          )}
          <div className="segmented-tabs" role="group" aria-label="Danh sách bạn bè">
            {[
              ['friends', 'Bạn bè'],
              ['requests', `Lời mời${requests ? ` (${requests})` : ''}`],
              ['blocked', 'Đã chặn']
            ].map(([key, label]) => (
              <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
          {friends.isLoading ? (
            <Loading />
          ) : friends.error ? (
            <ErrorState message={friends.error.message} retry={() => void friends.refetch()} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title={tab === 'friends' ? 'Tìm bạn cho ván tiếp theo' : 'Danh sách đang trống'}
              description={tab === 'friends' ? 'Tìm username để gửi lời mời kết bạn.' : undefined}
            />
          ) : (
            filtered.map(
              (item) =>
                item.player && (
                  <div className="person-row" key={item.id}>
                    <Avatar
                      name={item.player.displayName}
                      src={item.player.avatarUrl}
                      online={['ONLINE', 'IN_GAME'].includes(item.player.status ?? '')}
                    />
                    <div className="person-name">
                      <button
                        className="text-link"
                        onClick={() =>
                          void run(async () =>
                            setProfile(await platformApi('/players/' + item.player!.id))
                          )
                        }
                      >
                        {item.player.displayName}
                      </button>
                      <small>
                        {item.status === 'PENDING'
                          ? item.requesterId === account?.id
                            ? 'Đang chờ phản hồi'
                            : 'Muốn kết bạn với bạn'
                          : item.status === 'BLOCKED'
                            ? 'Đã chặn'
                            : item.player.status === 'HIDDEN'
                              ? 'Bạn bè'
                              : item.player.status === 'IN_GAME'
                                ? 'Trong ván'
                                : item.player.status === 'ONLINE'
                                  ? 'Đang online'
                                  : 'Offline'}
                      </small>
                    </div>
                    <div className="person-actions">
                      {item.status === 'PENDING' && item.requesterId !== account?.id && (
                        <>
                          <Button
                            busy={busy}
                            onClick={() =>
                              void run(async () => {
                                await friendshipService.respond(item.id, 'ACCEPT')
                                await refresh()
                                toast('Đã kết bạn!')
                              })
                            }
                          >
                            <UserCheck size={17} />
                            Chấp nhận
                          </Button>
                          <Button
                            variant="secondary"
                            busy={busy}
                            onClick={() =>
                              void run(async () => {
                                await friendshipService.respond(item.id, 'DECLINE')
                                await refresh()
                              })
                            }
                          >
                            Từ chối
                          </Button>
                        </>
                      )}
                      {item.status === 'ACCEPTED' && (
                        <Button
                          busy={busy}
                          variant="secondary"
                          disabled={!room}
                          title={!room ? 'Vào phòng trước để mời bạn' : undefined}
                          onClick={() =>
                            void run(async () => {
                              await command('room:invite', {
                                code: room!.code,
                                targetId: item.player!.id
                              })
                              toast('Đã gửi lời mời vào phòng.')
                            })
                          }
                        >
                          <Mail size={16} />
                          Mời chơi
                        </Button>
                      )}
                      <details className="row-menu">
                        <summary aria-label={'Thao tác với ' + item.player.displayName}>
                          •••
                        </summary>
                        <div>
                          {item.status !== 'BLOCKED' && (
                            <button
                              onClick={() =>
                                void run(async () => {
                                  if (await dialog.confirm('Chặn người chơi này?')) {
                                    await friendshipService.respond(item.id, 'BLOCK')
                                    await refresh()
                                  }
                                })
                              }
                            >
                              <Ban size={15} />
                              Chặn
                            </button>
                          )}
                          <button
                            onClick={() =>
                              void run(async () => {
                                if (
                                  await dialog.confirm(
                                    item.status === 'BLOCKED'
                                      ? 'Bỏ chặn người chơi này?'
                                      : 'Xóa quan hệ bạn bè/lời mời này?'
                                  )
                                ) {
                                  await friendshipService.respond(item.id, 'REMOVE')
                                  await refresh()
                                }
                              })
                            }
                          >
                            {item.status === 'BLOCKED' ? 'Bỏ chặn' : 'Xóa'}
                          </button>
                        </div>
                      </details>
                    </div>
                  </div>
                )
            )
          )}
        </section>
        <aside className="surface party-aside">
          <span className="eyebrow">CHƠI THEO NHÓM</span>
          <PartyPanel />
          {room && (
            <Link className="text-link" to={'/rooms/' + room.code}>
              Về phòng hiện tại <ArrowRight size={16} />
            </Link>
          )}
        </aside>
      </div>
      <Modal
        open={Boolean(profile)}
        title={profile?.displayName ?? 'Hồ sơ'}
        onClose={() => setProfile(null)}
      >
        {profile && (
          <div className="profile-preview">
            <Avatar name={profile.displayName} src={profile.avatarUrl} />
            <p>@{profile.username}</p>
            {profile.ratings?.map((rating) => (
              <div className="stat-line" key={rating.game}>
                <span>{rating.game}</span>
                <strong>{rating.rating} Elo</strong>
                <span>
                  {rating.wins}/{rating.played} thắng
                </span>
              </div>
            ))}
            <Button
              variant="secondary"
              onClick={() =>
                void run(async () => {
                  const reason = await dialog.prompt('Lý do báo cáo người chơi', 5)
                  if (reason) {
                    await platformApi('/reports', { targetId: profile.id, reason })
                    toast('Đã gửi báo cáo.')
                  }
                })
              }
            >
              Báo cáo người chơi
            </Button>
          </div>
        )}
      </Modal>
    </>
  )
}
