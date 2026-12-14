import { ArrowRight, Bot, Crown, LogIn, Plus, ScanLine, Search, Sparkles, Swords, Timer, TrendingUp, Trophy, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { UNO_RANKS, UNO_START_RATING, unoRank } from '@multigame/contracts/uno'
import { useApiQuery } from '../../hooks/useApiQuery'
import type { Player } from '../../services/api'
import { useAppStore } from '../../stores/app.store'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import PublicRoomList from '../lobby/components/PublicRoomList'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { useParty } from '../friendship/hooks/useParty'
import { PartyCard } from '../game-hub/components/PartyCard'
import { HubTabs, hubModeFrom } from '../game-hub/components/HubTabs'
import { useTabsInHeader } from '../game-hub/context'
import { ErrorState, Loading } from '../../components/feedback/Feedback'
import { Field, Select } from '../../components/ui/Field'
import { formatCompactCoins, XU_MIN_STAKE, XU_STAKE_PRESETS } from '../xu/hooks'
import { enterRoom } from '../../lib/game-navigation'
import { UnoRankBadge, UnoRankGuide, UnoRankIcon } from '../../games/uno/UnoRank'
import { UnoBotMascot } from './UnoBotMascot'
import './uno-hub.css'

type BotDifficulty = 'easy' | 'medium' | 'hard'

const DIFFICULTIES = [
  { key: 'easy', label: 'Dễ', note: 'Chơi chậm, đôi khi quên hô MỘT!', card: 'green-7' },
  { key: 'medium', label: 'Vừa', note: 'Ra bài đều tay, giữ lá hành động', card: 'blue-reverse' },
  { key: 'hard', label: 'Khó', note: 'Ưu tiên +2, bỏ lượt và đổi chiều', card: 'red-draw2' }
] as const

export default function UnoHub() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const action = useRoomActions()
  const { account, sessionReady, connected, room, rooms, connectionError } = useAppStore()
  const setDialog = useLobbyStore(state => state.setDialog)
  const setQueue = useLobbyStore(state => state.setQueue)
  const me = useApiQuery<Player>('me', '/me')
  const party = useParty(Boolean(account))
  const mode = hubModeFrom(params.get('mode'))
  const tabsInHeader = useTabsInHeader()
  const [xuStake, setXuStake] = useState(0)
  const [difficulty, setDifficulty] = useState<BotDifficulty>('medium')
  const bot = DIFFICULTIES.find(item => item.key === difficulty)!

  const guest = Boolean(account?.isGuest)
  const inRoom = Boolean(room)
  const canStart = Boolean(connected && sessionReady && account && !inRoom && !action.busy)
  const profile = me.data ?? account ?? undefined
  const ratingRow = profile?.ratings?.find(item => item.game === 'UNO')
  const elo = ratingRow?.rating ?? UNO_START_RATING
  const rankedPlayed = ratingRow && 'rankedPlayed' in ratingRow && typeof ratingRow.rankedPlayed === 'number' ? ratingRow.rankedPlayed : 0
  const rank = unoRank(elo)
  const nextRank = UNO_RANKS[UNO_RANKS.indexOf(rank) + 1]
  const progress = nextRank ? Math.min(100, Math.max(0, ((elo - rank.min) / (nextRank.min - rank.min)) * 100)) : 100
  const played = ratingRow?.played ?? 0
  const wins = ratingRow?.wins ?? 0
  const winRate = played ? Math.round((wins / played) * 100) : 0
  const statsReady = !me.isPending && !me.error
  const unoRooms = rooms.filter(item => item.game === 'UNO' && item.mode !== 'RANKED' && (xuStake === 0 || item.xuStake === xuStake))
  const actionError = action.error

  const queue = (ranked: boolean, withParty = false) => void action.run(async () => {
    const matchMode = ranked ? 'RANKED' : 'CASUAL'
    const stake = !ranked && !(withParty && (party.party?.players?.length ?? 0) > 2) ? xuStake || XU_MIN_STAKE : undefined
    const result = await action.command<{ waiting: boolean; code?: string }>('matchmaking:join', {
      game: 'UNO',
      mode: matchMode,
      ...(stake ? { xuStake: stake } : {}),
      ...(withParty && party.party ? { partyCode: party.party.code } : {})
    })
    if (result.waiting && !useAppStore.getState().room) setQueue({ game: 'UNO', mode: matchMode, since: Date.now(), xuStake: stake })
    else if (result.code) {
      const matched = useAppStore.getState().room
      if (matched?.code === result.code) enterRoom(navigate, matched)
    }
  })

  const practice = () => void action.run(async () => {
    await action.create({
      game: 'UNO',
      name: `Bàn luyện tập · bot ${bot.label.toLowerCase()}`,
      nickname: account?.username || account?.displayName || 'Người chơi',
      visibility: 'PRIVATE',
      settings: { mode: 'CASUAL', botPractice: true }
    })
    const created = useAppStore.getState().room
    if (!created) throw new Error('Chưa tạo được bàn luyện tập.')
    await action.command('room:bot', { code: created.code, difficulty })
    /* Practice rooms never auto-start: the player lands in the waiting room
       and presses "Bắt đầu ván MỘT!" themselves (even if they pre-ready). */
  })

  const createRoom = () => setDialog({ kind: 'create', game: 'UNO', visibility: 'PUBLIC', mode: 'CASUAL' })
  const joinRoom = () => setDialog({ kind: 'join' })

  return (
    <section className="mot-hub">
      {room && (
        <Link className="mot-resume" to={'/rooms/' + room.code}>
          <span className="mot-resume-dot" aria-hidden="true" />
          Bạn đang ở bàn <strong>{room.name}</strong>
          <span>Quay lại ván <ArrowRight size={16} /></span>
        </Link>
      )}

      <header className="mot-hero">
        <div className="mot-hero-copy">
          <span className="mot-eyebrow">Sảnh bài MỘT!</span>
          <h1 className="mot-wordmark">MỘT!</h1>
          <p className="mot-tagline">Đánh hết bài trước, hô MỘT! cho kịp. Bàn 2–6 người, mỗi lượt 30 giây.</p>
          <div className="mot-hero-chips">
            <span>2–6 người</span>
            <span>7 lá mỗi người</span>
            <span>Hô MỘT! trong 5 giây</span>
            <span>Ranked 4 người</span>
          </div>
          <div className="mot-hero-actions">
            <button type="button" className="mot-cta" disabled={!canStart || (mode === 'RANKED' && guest)} onClick={() => queue(mode === 'RANKED')}
              title={mode === 'RANKED' && guest ? 'Đăng nhập để đấu xếp hạng.' : inRoom ? 'Rời bàn hiện tại trước khi tìm trận mới.' : undefined}>
              <Search size={18} aria-hidden="true" />
              {mode === 'RANKED' ? 'Tìm trận xếp hạng' : 'Chơi ngay'}
            </button>
            {mode !== 'RANKED' && (
              <>
                <button type="button" className="mot-cta is-quiet" onClick={createRoom}>
                  <Plus size={18} aria-hidden="true" />Tạo bàn
                </button>
                <button type="button" className="mot-cta is-quiet" onClick={joinRoom}>
                  <ScanLine size={18} aria-hidden="true" />Nhập mã
                </button>
              </>
            )}
            {mode !== 'RANKED' && (
              <div className="mot-stake">
                <Field id="mot-hub-stake" label="Mức Xu">
                  <Select id="mot-hub-stake" value={String(xuStake)} onChange={event => setXuStake(Number(event.target.value))}>
                    <option value={0}>Tất cả</option>
                    {XU_STAKE_PRESETS.map(value => <option key={value} value={value}>{formatCompactCoins(value)} Xu</option>)}
                  </Select>
                </Field>
              </div>
            )}
          </div>
        </div>
        <div className="mot-hero-deck" aria-hidden="true">
          <img className="mot-deck-card is-left" src="/skins/uno/default/cards/green-skip.webp" alt="" />
          <img className="mot-deck-card is-back" src="/skins/uno/default/cards/card-back.webp" alt="" />
          <img className="mot-deck-card is-right" src="/skins/uno/default/cards/yellow-draw2.webp" alt="" />
          <span className="mot-deck-ribbon">Bàn 2–6 người</span>
        </div>
      </header>

      {!tabsInHeader && <HubTabs />}

      <section id="hub-panel" role="tabpanel" aria-labelledby={`hub-tab-${mode}`} className="mot-panel-area">
        {mode === 'CASUAL' && (
          <div className="mot-lobby">
            <div className="mot-top-grid">
              <section className="mot-panel mot-quick" aria-labelledby="mot-quick-title">
                <span className="mot-panel-kicker"><Swords size={14} aria-hidden="true" />Ghép bàn nhanh</span>
                <h2 id="mot-quick-title">Vào bàn, chia 7 lá, chơi tới lá cuối</h2>
                <p>Ghép nhanh 2 người cùng mức Xu. Bàn từ 3 đến 6 người chơi không đặt Xu.</p>
                <div className="mot-quick-meta">
                  <span><UsersRound size={15} aria-hidden="true" />2–6 người</span>
                  <span><Sparkles size={15} aria-hidden="true" />Chơi vui, không tụt hạng</span>
                  <span><Trophy size={15} aria-hidden="true" />{formatCompactCoins(xuStake || XU_MIN_STAKE)} Xu</span>
                </div>
                <div className="mot-quick-actions">
                  <button type="button" className="mot-cta" disabled={!canStart} onClick={() => queue(false)}
                    title={inRoom ? 'Rời bàn hiện tại trước khi tìm trận mới.' : undefined}>
                    <Search size={17} aria-hidden="true" />Tìm bàn trống
                  </button>
                  <button type="button" className="mot-cta is-quiet" onClick={createRoom}>
                    <Plus size={17} aria-hidden="true" />Mở bàn riêng
                  </button>
                </div>
              </section>

              <aside className="mot-panel mot-rank-card" aria-labelledby="mot-rank-title">
                <span className="mot-panel-kicker"><Crown size={14} aria-hidden="true" />Hồ sơ của bạn</span>
                {guest ? (
                  <div className="mot-rank-guest">
                    <h2 id="mot-rank-title">Đăng nhập để lưu bậc</h2>
                    <p>Khách vẫn chơi vui được, nhưng Elo và bậc MỘT! chỉ lưu cho tài khoản.</p>
                    <Link className="mot-cta" to="/login"><LogIn size={17} aria-hidden="true" />Đăng nhập</Link>
                  </div>
                ) : (
                  <>
                    <div className="mot-rank-head">
                      <UnoRankIcon rating={elo} className="mot-rank-crest-img" />
                      <div>
                        <h2 id="mot-rank-title">{rank.label}</h2>
                        <UnoRankBadge rating={elo} />
                      </div>
                    </div>
                    <div className="mot-progress">
                      <div className="mot-progress-label">
                        <span>{nextRank ? `Tiến tới ${nextRank.label}` : 'Bậc cao nhất'}</span>
                        <strong>{nextRank ? `${elo}/${nextRank.min}` : `${elo} Elo`}</strong>
                      </div>
                      <progress value={progress} max={100} aria-label={nextRank ? `Tiến trình lên ${nextRank.label}` : 'Đã đạt bậc cao nhất'} />
                    </div>
                    <dl className="mot-mini-stats">
                      <div><dt>Ván</dt><dd>{statsReady ? played : '—'}</dd></div>
                      <div><dt>Thắng</dt><dd>{statsReady ? wins : '—'}</dd></div>
                      <div><dt>Tỷ lệ</dt><dd>{statsReady && played ? `${winRate}%` : '—'}</dd></div>
                    </dl>
                    <Link className="mot-text-link" to="/leaderboard?game=UNO">
                      <Trophy size={15} aria-hidden="true" />Bảng xếp hạng MỘT!<ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </>
                )}
              </aside>
            </div>

            <section className="mot-panel mot-rooms" aria-labelledby="mot-rooms-title">
              <div className="mot-panel-head">
                <div>
                  <span className="mot-panel-kicker"><UsersRound size={14} aria-hidden="true" />Đang mở</span>
                  <h2 id="mot-rooms-title">Bàn chờ người</h2>
                </div>
                <button type="button" className="mot-cta is-quiet" onClick={joinRoom}>
                  <ScanLine size={16} aria-hidden="true" />Nhập mã bàn
                </button>
              </div>
              <div className="mot-room-list">
                <PublicRoomList
                  rooms={unoRooms}
                  connected={connected}
                  connectionError={connectionError}
                  limit={12}
                  emptyMessage="Chưa có bàn MỘT! nào đang mở. Mở bàn đầu tiên nhé!"
                  onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })}
                  onCreate={createRoom}
                />
              </div>
            </section>

            <div className="mot-bottom-grid">
              <section className="mot-panel mot-practice" aria-labelledby="mot-practice-title">
                <span className="mot-panel-kicker"><Bot size={14} aria-hidden="true" />Một mình cũng vui</span>
                <h2 id="mot-practice-title">Luyện tập cùng máy</h2>
                <p>Chơi miễn phí, không tính Elo hay Xu.</p>
                <UnoBotMascot card={bot.card} />
                <fieldset className="mot-difficulty" aria-describedby="mot-bot-note">
                  <legend>Độ khó của bot</legend>
                  {DIFFICULTIES.map(item => (
                    <label key={item.key} className={difficulty === item.key ? 'is-active' : ''}>
                      <input type="radio" name="mot-bot-difficulty" value={item.key} checked={difficulty === item.key}
                        onChange={() => setDifficulty(item.key)} />
                      <strong>{item.label}</strong>
                    </label>
                  ))}
                </fieldset>
                <p id="mot-bot-note" aria-live="polite">{bot.note}</p>
                <button type="button" className="mot-cta is-lime" disabled={!canStart || action.busy} onClick={practice}>
                  <Bot size={17} aria-hidden="true" />Đấu với bot
                </button>
              </section>

              <div className="mot-panel mot-guide">
                <section className="mot-skin" aria-labelledby="mot-skin-title">
                  <div className="mot-skin-copy">
                    <span className="mot-panel-kicker"><Sparkles size={14} aria-hidden="true" />Skin</span>
                    <h2 id="mot-skin-title">Neon Party</h2>
                    <p>Bàn neon, mặt sau bài phát sáng và giao diện rực rỡ cho ván MỘT! của bạn.</p>
                    <Link className="mot-cta is-quiet" to="/shop?game=UNO">Xem trong cửa hàng<ArrowRight size={15} aria-hidden="true" /></Link>
                  </div>
                  <img src="/skins/uno/neon/cards/card-back-neon.webp" alt="" />
                </section>
                <section className="mot-rules" aria-labelledby="mot-rules-title">
                  <span className="mot-panel-kicker"><Timer size={14} aria-hidden="true" />Luật nhanh</span>
                  <h2 id="mot-rules-title">30 giây để ra bài</h2>
                  <ul>
                    <li><i className="mot-dot is-red" aria-hidden="true" />Đánh lá cùng màu hoặc cùng số với lá trên cùng.</li>
                    <li><i className="mot-dot is-yellow" aria-hidden="true" />Bỏ lượt, đổi chiều, rút 2; lá đặc biệt đổi màu.</li>
                    <li><i className="mot-dot is-green" aria-hidden="true" />Còn 1 lá phải hô MỘT! trong 5 giây, quên phạt rút 2.</li>
                    <li><i className="mot-dot is-blue" aria-hidden="true" />Không cộng dồn +2/+4. Hết bài trước là thắng.</li>
                  </ul>
                </section>
              </div>
            </div>
          </div>
        )}

        {mode === 'RANKED' && (
          <div className="mot-ranked">
            <div className="mot-top-grid">
              <section className="mot-panel mot-ranked-id" aria-labelledby="mot-ranked-title">
                <span className="mot-panel-kicker"><Crown size={14} aria-hidden="true" />Xếp hạng tổng</span>
                <h2 id="mot-ranked-title">Hạng MỘT! của bạn</h2>
                {!sessionReady || !account || (!guest && me.isPending) ? (
                  <Loading label="Đang tải Elo…" />
                ) : guest ? (
                  <div className="mot-rank-guest">
                    <p>Đăng nhập để leo bậc từ Tân Thủ đến Vô Song.</p>
                    <Link className="mot-cta" to="/login"><LogIn size={17} aria-hidden="true" />Đăng nhập</Link>
                  </div>
                ) : me.error ? (
                  <ErrorState message="Chưa tải được Elo MỘT!." retry={() => void me.refetch()} />
                ) : (
                  <div className="mot-ranked-identity">
                    <UnoRankIcon rating={elo} className="mot-rank-crest-img is-large" />
                    <div className="mot-ranked-copy">
                      <span className="mot-ranked-label">Elo hiện tại</span>
                      <div className="mot-ranked-elo">
                        <strong>{elo}</strong>
                        <span>{rank.label}</span>
                      </div>
                      <UnoRankBadge rating={elo} compact />
                      <div className="mot-progress">
                        <div className="mot-progress-label">
                          <span>{nextRank ? `Tiến tới ${nextRank.label}` : 'Bậc cao nhất'}</span>
                          <strong>{nextRank ? `${nextRank.min} điểm` : 'Vô Song'}</strong>
                        </div>
                        <progress value={progress} max={100} aria-label={nextRank ? `Tiến trình lên ${nextRank.label}` : 'Đã đạt bậc cao nhất'} />
                      </div>
                    </div>
                  </div>
                )}
              </section>

              <section className="mot-panel mot-ranked-queue" aria-labelledby="mot-queue-title">
                <span className="mot-panel-kicker"><Swords size={14} aria-hidden="true" />Đấu xếp hạng</span>
                <h2 id="mot-queue-title">Bàn 4 người thật</h2>
                <div className="mot-four" aria-hidden="true">
                  <span /><span /><span /><span />
                </div>
                <p>Ghép đúng 4 tài khoản đăng ký, không bot. Thứ hạng cuối ván quyết định điểm lên hoặc xuống bậc.</p>
                <button type="button" className="mot-cta" disabled={guest || !canStart} onClick={() => queue(true)}
                  title={guest ? 'Đăng nhập để đấu xếp hạng.' : inRoom ? 'Rời bàn hiện tại trước khi tìm trận mới.' : undefined}>
                  {guest ? <LogIn size={17} aria-hidden="true" /> : <Swords size={17} aria-hidden="true" />}
                  Tìm trận xếp hạng<ArrowRight size={16} aria-hidden="true" />
                </button>
                <p className="mot-queue-note">
                  {guest ? <Link to="/login">Đăng nhập để đấu xếp hạng</Link>
                    : inRoom ? 'Rời bàn hiện tại để bắt đầu trận mới.'
                    : !connected ? 'Đang kết nối máy chủ…'
                    : 'Sẵn sàng cho ván tiếp theo'}
                </p>
              </section>
            </div>

            <dl className="mot-stat-strip" aria-label="Thống kê MỘT!">
              <div><dt><Trophy size={18} aria-hidden="true" />Số ván xếp hạng</dt><dd>{statsReady ? rankedPlayed : '—'}</dd></div>
              <div><dt><TrendingUp size={18} aria-hidden="true" />Tỷ lệ thắng mọi chế độ</dt><dd>{statsReady && played ? `${winRate}%` : '—'}</dd></div>
              <div><dt><Crown size={18} aria-hidden="true" />Tổng số ván thắng</dt><dd>{statsReady ? wins : '—'}</dd></div>
            </dl>

            <section className="mot-panel mot-rank-guide-panel">
              <UnoRankGuide rating={elo} />
            </section>

            <Link className="mot-leaderboard" to="/leaderboard?game=UNO">
              <Trophy size={16} aria-hidden="true" />Bảng xếp hạng MỘT!<ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        )}

        {mode === 'PARTY' && (
          <div className="mot-panel mot-party">
            <PartyCard
              party={party.party}
              loading={party.loading}
              busy={party.busy || action.busy}
              error={party.error}
              isHost={Boolean(party.party && account && party.party.hostId === account.id)}
              connected={canStart}
              onRefresh={party.refresh}
              onCreate={party.create}
              onJoin={party.join}
              onLeave={party.leave}
              onQueue={() => queue(false, true)}
            />
          </div>
        )}
      </section>

      {actionError && <p className="field-error" role="alert">{actionError}</p>}
    </section>
  )
}
