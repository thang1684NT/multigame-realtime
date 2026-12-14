import {
  Award, BarChart3, Bell, CheckCircle2, EyeOff, LogOut, Lock, Save, Settings2, Swords, Trophy, UserRound, Volume2
} from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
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
import { readImageFile } from '../../../utils/media'
import { AvatarEditor } from './AvatarEditor'
import { ProgressPanel } from './ProgressPanel'
import { CHESS_POOLS } from '@multigame/contracts/chess'
import { ChessRankGuide, ChessRankProgress } from '../../chess-ranks/ChessRankPanel'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { XiangqiRankBadge, XiangqiRankGuide, XiangqiRankProgress } from '../../xiangqi/XiangqiRank'

type Me = Player & { achievements?: Array<{ key: string }> }
type ProfileTab = 'profile' | 'progress' | 'rank' | 'achievements' | 'settings'

const TABS: Array<{ key: ProfileTab; label: string; icon: typeof UserRound }> = [
  { key: 'profile', label: 'Hồ sơ', icon: UserRound },
  { key: 'progress', label: 'Hành trình', icon: Award },
  { key: 'rank', label: 'Xếp hạng', icon: BarChart3 },
  { key: 'achievements', label: 'Thành tích', icon: Trophy },
  { key: 'settings', label: 'Cài đặt', icon: Settings2 }
]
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
const achievementHints: Record<string, string> = {
  FIRST_MATCH: 'Hoàn thành ván đầu tiên.',
  FIRST_WIN: 'Thắng ván đầu tiên.',
  FIVE_WINS: 'Thắng 5 ván trong cùng một trò chơi.',
  WIN_STREAK: 'Thắng 3 ván liên tiếp.',
  CHECKMATE: 'Chiếu hết đối thủ trong cờ vua.',
  ARTIST: 'Hoàn thành một trận Vẽ đoán chữ.',
  FAST_GUESSER: 'Đoán đúng trong 5 giây.',
  PERFECT_CARO: 'Tạo hàng 5 quân ở nước thứ 9 của ván Caro.',
  THREE_GAMES: 'Hoàn thành trận ở 3 trò chơi khác nhau.'
}

export default function ProfilePage() {
  const me = useApiQuery<Me>('me', '/me')
  const [searchParams, setSearchParams] = useSearchParams()
  const { busy, run, error, setError } = useAction()
  const requestedTab = searchParams.get('tab')
  const tab: ProfileTab = TABS.some(item => item.key === requestedTab) ? requestedTab as ProfileTab : 'profile'
  const setTab = (next: ProfileTab) => {
    const params = new URLSearchParams(searchParams)
    params.set('tab', next)
    setSearchParams(params, { replace: true })
    setError('')
  }
  const defaultAvatars = useApiQuery<Array<{ id: string; label: string; path: string }>>('default-avatars', '/avatars/defaults', tab === 'profile')
  const dialog = useDialog()
  const navigate = useNavigate()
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

  const earnedKeys = new Set(account.achievements?.map(item => item.key) ?? [])
  const totalPlayed = account.ratings?.reduce((sum, row) => sum + row.played, 0) ?? 0
  const bestChess = [...(account.chessRatings ?? [])].sort((left, right) => right.rating - left.rating)[0]
  const bestXiangqi = [...(account.xiangqiRatings ?? [])].sort((left, right) => right.rating - left.rating)[0]
  const caroStats = account.ratings?.find(row => row.game === 'CARO')

  const logout = () => void run(async () => {
    if (await dialog.confirm('Đăng xuất tài khoản này?')) {
      await authService.logout()
      navigate('/')
      toast('Đã đăng xuất.', 'info')
    }
  })

  return (
    <>
      <PageHeading
        eyebrow="GÓC CỦA BẠN"
        title="Hồ sơ & cài đặt"
        action={<span className="profile-heading-badge"><Trophy size={15} />{earnedKeys.size}/{Object.keys(achievementLabels).length} thành tích</span>}
      />
      <div className="profile-layout">
        <aside className="surface profile-summary">
          <Avatar name={account.displayName} src={account.avatarUrl} />
          <h2>{account.displayName}</h2>
          <p className="muted">@{account.username}</p>
          <dl className="profile-quick-stats">
            <div><dt>Trận đã chơi</dt><dd>{totalPlayed}</dd></div>
            <div><dt>Thành tích</dt><dd>{earnedKeys.size}/{Object.keys(achievementLabels).length}</dd></div>
          </dl>
          <div className="profile-highlights">
            <h3><Award size={15} />Hạng hiện tại</h3>
            <div className="profile-highlight-row">
              <span>Cờ vua{bestChess ? ` · ${CHESS_POOLS[bestChess.pool].label}` : ''}</span>
              {bestChess
                ? <RankBadge rating={bestChess.rating} placementPlayed={bestChess.placementPlayed} compact />
                : <small>Chưa xếp hạng</small>}
            </div>
            <div className="profile-highlight-row">
              <span>Cờ tướng{bestXiangqi ? ` · ${XIANGQI_VARIANTS[bestXiangqi.variant].label}` : ''}</span>
              {bestXiangqi
                ? <XiangqiRankBadge rating={bestXiangqi.rating} placementPlayed={bestXiangqi.placementPlayed} />
                : <small>Chưa xếp hạng</small>}
            </div>
            <div className="profile-highlight-row">
              <span>Caro</span>
              <small>{caroStats ? `${caroStats.rating} Elo` : 'Chưa xếp hạng'}</small>
            </div>
          </div>
        </aside>

        <section className="surface profile-editor">
          <div className="segmented-tabs profile-tabs" role="tablist" aria-label="Hồ sơ và cài đặt">
            {TABS.map(({ key, label, icon: Icon }, index) => <button
              key={key}
              type="button"
              role="tab"
              id={`profile-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={tab === key ? `profile-panel-${key}` : undefined}
              tabIndex={tab === key ? 0 : -1}
              onKeyDown={event => {
                const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: TABS.length - 1 }[event.key]
                if (target === undefined) return
                event.preventDefault()
                const next = TABS[(target + TABS.length) % TABS.length].key
                setTab(next)
                document.getElementById(`profile-tab-${next}`)?.focus()
              }}
              className={tab === key ? 'active' : ''}
              onClick={() => setTab(key)}
            ><Icon size={15} />{label}</button>)}
          </div>

          <div role="tabpanel" id={`profile-panel-${tab}`} aria-labelledby={`profile-tab-${tab}`} className="profile-tab-panel">
            {tab === 'progress' && <ProgressPanel />}
            {tab === 'profile' && (
              <form
                key={account.id + account.displayName}
                onSubmit={(event) => {
                  event.preventDefault()
                  const data = new FormData(event.currentTarget)
                  void run(async () => {
                    await platformApi('/me', { displayName: data.get('displayName') }, 'PATCH')
                    await me.refetch()
                    toast('Đã lưu hồ sơ.')
                  })
                }}
              >
                <h2>Bạn muốn được gọi là gì?</h2>
                <Field id="profile-name" label="Tên hiển thị" hint="Có thể đổi tên một lần mỗi 7 ngày.">
                  <Input id="profile-name" name="displayName" defaultValue={account.displayName} minLength={2} maxLength={24} required />
                </Field>
                <AvatarEditor
                  name={account.displayName}
                  avatarUrl={account.avatarUrl}
                  defaultAvatars={defaultAvatars.data}
                  loading={defaultAvatars.isLoading}
                  busy={busy}
                  onUpload={file => void run(async () => {
                    const data = await readImageFile(file, 2)
                    await platformApi('/me/avatar', { data })
                    await me.refetch()
                    toast('Đã cập nhật ảnh đại diện.')
                  })}
                  onPickDefault={index => void run(async () => {
                    await platformApi('/me/avatar/default', { index })
                    await me.refetch()
                    toast('Đã cập nhật ảnh đại diện.')
                  })}
                />
                <Button busy={busy}><Save size={17} />Lưu hồ sơ</Button>
              </form>
            )}

            {tab === 'rank' && (
              <div className="profile-rank-layout">
                <section className="profile-rank-block" aria-labelledby="profile-chess-heading">
                  <header className="profile-block-heading">
                    <span className="profile-block-icon"><Swords size={18} /></span>
                    <div><h2 id="profile-chess-heading">Cờ vua</h2><p>Ba thể thức dùng chung thang Elo, xếp hạng riêng.</p></div>
                  </header>
                  <div className="profile-rank-list">
                    {Object.entries(CHESS_POOLS).map(([pool, preset]) => <article className="profile-rank-row" key={pool}>
                      <h3>{preset.label} · {preset.clock}</h3>
                      <ChessRankProgress rating={account.chessRatings?.find(row => row.pool === pool)} />
                    </article>)}
                  </div>
                  <ChessRankGuide />
                </section>
                <section className="profile-rank-block" aria-labelledby="profile-xiangqi-heading">
                  <header className="profile-block-heading">
                    <span className="profile-block-icon"><Swords size={18} /></span>
                    <div><h2 id="profile-xiangqi-heading">Cờ tướng</h2><p>Cờ ngửa và cờ úp có thứ hạng riêng.</p></div>
                  </header>
                  <div className="profile-rank-list">
                    {Object.entries(XIANGQI_VARIANTS).map(([variant, info]) => <article className="profile-rank-row" key={variant}>
                      <h3>{info.label}</h3>
                      <XiangqiRankProgress rating={account.xiangqiRatings?.find(row => row.variant === variant)} />
                    </article>)}
                  </div>
                  <XiangqiRankGuide />
                </section>
                <section className="profile-rank-block" aria-labelledby="profile-casual-heading">
                  <header className="profile-block-heading">
                    <span className="profile-block-icon"><BarChart3 size={18} /></span>
                    <div><h2 id="profile-casual-heading">Caro & Vẽ đoán chữ</h2><p>Thống kê phòng chơi thường.</p></div>
                  </header>
                  <div className="profile-casual-grid">
                    {Object.entries(GAME_META).map(([game, meta]) => {
                      if (game === 'CHESS' || game === 'XIANGQI' || game === 'MEONO') return null
                      const stats = account.ratings?.find(row => row.game === game)
                      return <article className="profile-casual-card" key={game}>
                        <h3>{meta.name}</h3>
                        <strong>{stats?.rating ?? 1000} <small>Elo</small></strong>
                        <div className="profile-casual-stats">
                          <span>{stats?.played ?? 0} trận</span>
                          <span>{stats?.wins ?? 0} thắng</span>
                          <span>{stats?.draws ?? 0} hòa</span>
                          <span>{stats?.losses ?? 0} thua</span>
                        </div>
                      </article>
                    })}
                  </div>
                </section>
              </div>
            )}

            {tab === 'achievements' && (
              <div className="profile-achievements">
                <header className="profile-block-heading">
                  <span className="profile-block-icon"><Trophy size={18} /></span>
                  <div><h2>Bộ sưu tập thành tích</h2><p>Đã mở {earnedKeys.size}/{Object.keys(achievementLabels).length}. Chơi thêm để mở khóa phần còn lại.</p></div>
                </header>
                <ul className="achievement-grid">
                  {Object.entries(achievementLabels).map(([key, label]) => {
                    const earned = earnedKeys.has(key)
                    return <li key={key} className={earned ? 'is-earned' : 'is-locked'}>
                      <span className="achievement-icon">{earned ? <CheckCircle2 size={19} /> : <Lock size={17} />}</span>
                      <div><strong>{label}</strong><small>{earned ? 'Đã mở khóa' : achievementHints[key] ?? 'Chưa mở khóa'}</small></div>
                    </li>
                  })}
                </ul>
              </div>
            )}

            {tab === 'settings' && (
              <div className="profile-settings">
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    const data = new FormData(event.currentTarget)
                    void run(async () => {
                      await platformApi('/me', {
                        displayName: account.displayName,
                        avatarUrl: account.avatarUrl ?? '',
                        settings: {
                          sound: data.has('sound'),
                          notifications: data.has('notifications'),
                          hideOnline: data.has('hideOnline')
                        }
                      }, 'PATCH')
                      await me.refetch()
                      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
                      toast('Đã lưu tùy chọn.')
                    })
                  }}
                >
                  <h2>Theo cách bạn thích</h2>
                  {[
                    { key: 'sound', icon: <Volume2 />, title: 'Âm thanh báo lượt', description: 'Nhắc khi đến lượt của bạn.', checked: account.settings?.sound ?? true },
                    { key: 'notifications', icon: <Bell />, title: 'Thông báo mới', description: 'Hiện lời nhắc khi bạn bè gửi lời mời.', checked: account.settings?.notifications ?? true },
                    { key: 'hideOnline', icon: <EyeOff />, title: 'Ẩn trạng thái online', description: 'Bạn bè không thấy trạng thái hoạt động.', checked: account.settings?.hideOnline ?? false }
                  ].map((item) => (
                    <label className="setting-row" key={item.key}>
                      {item.icon}
                      <span><strong>{item.title}</strong><small>{item.description}</small></span>
                      <input type="checkbox" name={item.key} defaultChecked={item.checked} />
                    </label>
                  ))}
                  <Button busy={busy}><Save size={17} />Lưu tùy chọn</Button>
                </form>

                <form
                  className="profile-security-form"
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
                    <Input id="old-password" name="oldPassword" type="password" autoComplete="current-password" required />
                  </Field>
                  <Field id="new-password" label="Mật khẩu mới">
                    <Input id="new-password" name="newPassword" type="password" minLength={10} autoComplete="new-password" required />
                  </Field>
                  <Button busy={busy}>Đổi mật khẩu</Button>
                </form>

                <div className="profile-danger-zone">
                  <div><strong>Đăng xuất</strong><small>Thoát khỏi tài khoản trên thiết bị này.</small></div>
                  <Button variant="secondary" busy={busy} onClick={logout}><LogOut size={17} />Đăng xuất</Button>
                </div>
              </div>
            )}

            {error && <p role="alert" className="field-error">{error}</p>}
          </div>
        </section>
      </div>
    </>
  )
}
