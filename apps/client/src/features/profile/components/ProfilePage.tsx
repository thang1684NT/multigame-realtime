import { Bell, EyeOff, LogOut, Save, Trophy, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { PageHeading } from '../../../components/common/PageHeading'
import { ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Field, Input } from '../../../components/ui/Field'
import { GAME_META } from '../../../constants/games'
import { useAction } from '../../../hooks/useAction'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { platformApi, type Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import { authService } from '../../auth/services/auth.service'
import { mediaUrl, readImageFile } from '../../../utils/media'
import { CHESS_POOLS } from '@multigame/contracts/chess'
import { ChessRankGuide, ChessRankProgress } from '../../chess-ranks/ChessRankPanel'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { XiangqiRankGuide, XiangqiRankProgress } from '../../xiangqi/XiangqiRank'
type Me = Player & { achievements?: Array<{ key: string }> }
const achievementLabels: Record<string, string> = {
  FIRST_MATCH: 'Trận đầu tiên',
  FIRST_WIN: 'Chiến thắng đầu tiên',
  FIVE_WINS: '5 chiến thắng',
  WIN_STREAK: 'Chuỗi 3 chiến thắng',
  CHECKMATE: 'Chiếu hết',
  ARTIST: 'Họa sĩ',
  FAST_GUESSER: 'Đoán nhanh',
  PERFECT_CARO: 'Caro hoàn hảo',
  THREE_GAMES: 'Chơi đủ 3 game'
}
export default function ProfilePage() {
  const me = useApiQuery<Me>('me', '/me'),
    [tab, setTab] = useState('profile'),
    defaultAvatars = useApiQuery<Array<{ id: string; label: string; path: string }>>('default-avatars', '/avatars/defaults', tab === 'profile'),
    { busy, run, error, setError } = useAction(),
    dialog = useDialog(),
    navigate = useNavigate()
  useEffect(() => {
    if (me.data) {
      useAppStore.getState().set({ account: me.data })
      try {
        localStorage.setItem('multigame-preferences', JSON.stringify(me.data.settings ?? {}))
      } catch {
        /* Optional storage. */
      }
    }
  }, [me.data])
  if (me.isLoading) return <Loading />
  if (me.error) return <ErrorState message={me.error.message} retry={() => void me.refetch()} />
  const account = me.data
  if (!account) return null
  return (
    <>
      <PageHeading
        eyebrow="GÓC CỦA BẠN"
        title="Hồ sơ & cài đặt"
        action={
          <Button
            variant="secondary"
            busy={busy}
            onClick={() =>
              void run(async () => {
                if (await dialog.confirm('Đăng xuất tài khoản này?')) {
                  await authService.logout()
                  navigate('/')
                  toast('Đã đăng xuất.', 'info')
                }
              })
            }
          >
            <LogOut size={17} />
            Đăng xuất
          </Button>
        }
      />
      <div className="profile-layout">
        <aside className="surface profile-summary">
          <Avatar name={account.displayName} src={account.avatarUrl} />
          <h2>{account.displayName}</h2>
          <p className="muted">@{account.username}</p>
          <div className="profile-game-stats">
            {Object.entries(GAME_META).map(([game, meta]) => {
              if (game === 'CHESS' || game === 'XIANGQI') return null
              const stats = account.ratings?.find((row) => row.game === game)
              return (
                <div className="stat-line" key={game}>
                  <span>{meta.name}</span>
                  <strong>
                    {stats?.rating ?? 1000} <small>Elo</small>
                  </strong>
                  <small>{stats?.played ?? 0} trận</small>
                </div>
              )
            })}
          </div>
          <div className="chess-profile-ratings">
            <h3>Xếp hạng cờ vua</h3>
            {Object.entries(CHESS_POOLS).map(([pool, preset]) => <div key={pool}>
              <h4>{preset.label} {preset.clock}</h4>
              <ChessRankProgress rating={account.chessRatings?.find(row => row.pool === pool)} />
            </div>)}
          </div>
          <ChessRankGuide />
          <div className="chess-profile-ratings"><h3>Xếp hạng cờ tướng</h3>
            {Object.entries(XIANGQI_VARIANTS).map(([variant, info]) => <div key={variant}><h4>{info.label}</h4>
              <XiangqiRankProgress rating={account.xiangqiRatings?.find(row => row.variant === variant)} />
            </div>)}
          </div>
          <XiangqiRankGuide />
          <h3>
            <Trophy size={16} />
            Thành tích
          </h3>
          <div className="achievement-list">
            {account.achievements?.length ? (
              account.achievements.map((item) => (
                <span className="tag" key={item.key}>
                  {achievementLabels[item.key] ?? item.key}
                </span>
              ))
            ) : (
              <p className="hint">Hoàn thành một ván để mở thành tích đầu tiên.</p>
            )}
          </div>
        </aside>
        <section className="surface profile-editor">
          <div className="segmented-tabs">
            {[
              ['profile', 'Hồ sơ'],
              ['preferences', 'Tùy chọn'],
              ['security', 'Bảo mật']
            ].map(([key, label]) => (
              <button
                className={tab === key ? 'active' : ''}
                key={key}
                onClick={() => {
                  setTab(key)
                  setError('')
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'profile' && (
            <form
              key={account.id + account.displayName}
              onSubmit={(event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                void run(async () => {
                  await platformApi(
                    '/me',
                    {
                      displayName: data.get('displayName'),
                    },
                    'PATCH'
                  )
                  await me.refetch()
                  toast('Đã lưu hồ sơ.')
                })
              }}
            >
              <h2>Bạn muốn được gọi là gì?</h2>
              <Field
                id="profile-name"
                label="Tên hiển thị"
                hint="Có thể đổi tên một lần mỗi 7 ngày."
              >
                <Input
                  id="profile-name"
                  name="displayName"
                  defaultValue={account.displayName}
                  minLength={2}
                  maxLength={24}
                  required
                />
              </Field>
              <Field
                id="profile-avatar"
                label="Ảnh đại diện"
                hint="Chọn ảnh PNG, JPG hoặc WebP, tối đa 2 MB."
              >
                <Input
                  id="profile-avatar"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={event => {
                    const file = event.target.files?.[0]
                    if (file) void run(async () => {
                      const data = await readImageFile(file, 2)
                      await platformApi('/me/avatar', { data })
                      await me.refetch()
                      toast('Đã cập nhật ảnh đại diện.')
                    })
                    event.target.value = ''
                  }}
                />
              </Field>
              <Field
                id="default-avatar"
                label="Hoặc chọn avatar mặc định"
                hint="Áp dụng ngay, đổi lại bất cứ lúc nào."
              >
                {defaultAvatars.isLoading ? <p className="muted">Đang tải avatar mặc định…</p> : defaultAvatars.data ? (
                  <div className="default-avatar-picker" role="radiogroup" aria-label="Avatar mặc định">
                    {defaultAvatars.data.map((avatar, index) => (
                      <button
                        key={avatar.id}
                        type="button"
                        role="radio"
                        aria-checked={account.avatarUrl === avatar.path}
                        aria-label={'Dùng avatar ' + avatar.label}
                        title={avatar.label}
                        className={account.avatarUrl === avatar.path ? 'active' : ''}
                        disabled={busy}
                        onClick={() => void run(async () => {
                          await platformApi('/me/avatar/default', { index })
                          await me.refetch()
                          toast('Đã cập nhật ảnh đại diện.')
                        })}
                      >
                        <img src={mediaUrl(avatar.path)} alt="" referrerPolicy="no-referrer" />
                      </button>
                    ))}
                  </div>
                ) : <p className="muted">Chưa tải được danh sách avatar mặc định.</p>}
              </Field>
              <Button busy={busy}>
                <Save size={17} />
                Lưu hồ sơ
              </Button>
            </form>
          )}
          {tab === 'preferences' && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                void run(async () => {
                  await platformApi(
                    '/me',
                    {
                      displayName: account.displayName,
                      avatarUrl: account.avatarUrl ?? '',
                      settings: {
                        sound: data.has('sound'),
                        notifications: data.has('notifications'),
                        hideOnline: data.has('hideOnline')
                      }
                    },
                    'PATCH'
                  )
                  await me.refetch()
                  void queryClient.invalidateQueries({ queryKey: ['notifications'] })
                  toast('Đã lưu tùy chọn.')
                })
              }}
            >
              <h2>Theo cách bạn thích</h2>
              {[
                {
                  key: 'sound',
                  icon: <Volume2 />,
                  title: 'Âm thanh báo lượt',
                  description: 'Nhắc khi đến lượt của bạn.',
                  checked: account.settings?.sound ?? true
                },
                {
                  key: 'notifications',
                  icon: <Bell />,
                  title: 'Thông báo mới',
                  description: 'Hiện lời nhắc khi bạn bè gửi lời mời.',
                  checked: account.settings?.notifications ?? true
                },
                {
                  key: 'hideOnline',
                  icon: <EyeOff />,
                  title: 'Ẩn trạng thái online',
                  description: 'Bạn bè không thấy trạng thái hoạt động.',
                  checked: account.settings?.hideOnline ?? false
                }
              ].map((item) => (
                <label className="setting-row" key={item.key}>
                  {item.icon}
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.description}</small>
                  </span>
                  <input type="checkbox" name={item.key} defaultChecked={item.checked} />
                </label>
              ))}
              <Button busy={busy}>
                <Save size={17} />
                Lưu tùy chọn
              </Button>
            </form>
          )}
          {tab === 'security' && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = event.currentTarget,
                  data = Object.fromEntries(new FormData(form))
                void run(async () => {
                  await platformApi('/me/password', data)
                  window.dispatchEvent(new Event('session-changed'))
                  form.reset()
                  toast('Đã đổi mật khẩu và thu hồi các phiên cũ.')
                })
              }}
            >
              <h2>Đổi mật khẩu</h2>
              <Field id="old-password" label="Mật khẩu hiện tại">
                <Input
                  id="old-password"
                  name="oldPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </Field>
              <Field id="new-password" label="Mật khẩu mới">
                <Input
                  id="new-password"
                  name="newPassword"
                  type="password"
                  minLength={10}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Button busy={busy}>Đổi mật khẩu</Button>
            </form>
          )}
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
        </section>
      </div>
    </>
  )
}
