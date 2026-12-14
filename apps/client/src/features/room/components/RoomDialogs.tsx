import type { GameKey } from '@multigame/contracts'
import { CHESS_POOLS, type ChessPool } from '@multigame/contracts/chess'
import { ChessPoolPicker } from '../../chess-ranks/ChessRankPanel'
import { ArrowRight, Plus, Search, UsersRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { useAppStore } from '../../../stores/app.store'
import { useLobbyStore } from '../../lobby/stores/lobby.store'
import { useRoomActions } from '../hooks/useRoomActions'
import { XiangqiVariantPicker } from '../../xiangqi/XiangqiRank'
import { XIANGQI_VARIANTS, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { RoomClockSettings } from './RoomClockSettings'
import { formatCompactCoins, XU_STAKE_PRESETS } from '../../xu/hooks'

export function QueueStatus() {
  const queue = useLobbyStore((state) => state.queue),
    setQueue = useLobbyStore((state) => state.setQueue),
    { command, run, busy, error } = useRoomActions(),
    [seconds, setSeconds] = useState(0),
    connected = useAppStore((state) => state.connected)
  useEffect(() => {
    if (!queue) return
    const update = () => setSeconds(Math.floor((Date.now() - queue.since) / 1000))
    update()
    const timer = window.setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [queue])
  useEffect(() => {
    if (!connected) setQueue(null)
  }, [connected, setQueue])
  if (!queue) return null
  return (
    <Modal
      open
      title="Đang tìm đối thủ"
      onClose={() =>
        void run(async () => {
          await command('matchmaking:cancel', {})
          setQueue(null)
        })
      }
    >
      <div className="queue-search-visual" aria-hidden="true">
        <i /><i />
        <Search size={30} />
      </div>
      <div className="queue-time" role="timer" aria-label="Thời gian chờ">{Math.floor(seconds / 60).toString().padStart(2, '0')}<span>:</span>{(seconds % 60).toString().padStart(2, '0')}</div>
      <p className="queue-mode">
        {GAME_META[queue.game].name} <span>·</span> {queue.mode === 'RANKED' ? 'Xếp hạng' : 'Chơi vui'}
        {queue.pool && ` · ${CHESS_POOLS[queue.pool].label} ${CHESS_POOLS[queue.pool].clock}`}
        {queue.variant && ` · ${XIANGQI_VARIANTS[queue.variant].label}${queue.clock ? '' : ' · 20+0'}`}
        {queue.clock && ` · ${queue.clock.timeSeconds < 0 ? 'Không giới hạn' : queue.clock.timeSeconds / 60 + '+' + queue.clock.increment}`}
        {queue.clock && queue.clock.turnSeconds > 0 && ` · ${queue.clock.turnSeconds} giây/nước`}
        {queue.xuStake && ` · Cược ${formatCompactCoins(queue.xuStake)} Xu`}
      </p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <Button
        className="full-width"
        variant="secondary"
        busy={busy}
        onClick={() =>
          void run(async () => {
            await command('matchmaking:cancel', {})
            setQueue(null)
          })
        }
      >
        Hủy tìm trận
      </Button>
    </Modal>
  )
}
export function RoomDialogs() {
  const dialog = useLobbyStore((state) => state.dialog),
    setDialog = useLobbyStore((state) => state.setDialog),
    setQueue = useLobbyStore((state) => state.setQueue),
    account = useAppStore((state) => state.account),
    nickname = useAppStore((state) => state.nickname),
    setNickname = useAppStore((state) => state.setNickname),
    { busy, error, setError, run, create, join, command } = useRoomActions()
  const [mode, setMode] = useState<'CASUAL' | 'RANKED'>('CASUAL'),
    [xuStakePreset, setXuStakePreset] = useState('200'),
    [xuStakeCustom, setXuStakeCustom] = useState('200'),
    [createGame, setCreateGame] = useState<GameKey>('CHESS'),
    [rankedCreation, setRankedCreation] = useState(false),
    [pool, setPool] = useState<ChessPool>('BLITZ'),
    [variant, setVariant] = useState<XiangqiVariant>('OPEN'),
    [protect, setProtect] = useState(false)
  useEffect(() => {
    setError('')
    // The protect tick only applies to creating a room; joining shows the
    // password field directly when the target room has one.
    setProtect(false)
    setRankedCreation(false)
    if (dialog?.kind === 'create') { setVariant(dialog.variant ?? 'OPEN'); setCreateGame(dialog.game);
      if (dialog.xuStake) { setXuStakePreset(XU_STAKE_PRESETS.includes(dialog.xuStake) ? String(dialog.xuStake) : 'custom'); setXuStakeCustom(String(dialog.xuStake)) } }
  }, [dialog, setError])
  const close = () => {
    if (!busy) setDialog(null)
  }
  const resolveXuStake = () => xuStakePreset === 'custom' ? Number(xuStakeCustom) : Number(xuStakePreset)
  const xuStakeValid = Number.isInteger(resolveXuStake()) && resolveXuStake() >= 200 && resolveXuStake() <= 20000
  const xuStakeField = (idPrefix: string) => (
    <>
      <Field id={`${idPrefix}-xu-stake`} label="Mức cược Xu mỗi người">
        <Select id={`${idPrefix}-xu-stake`} value={xuStakePreset} onChange={event => setXuStakePreset(event.target.value)}>
          {XU_STAKE_PRESETS.map(value => <option key={value} value={value}>{formatCompactCoins(value)} Xu</option>)}
          <option value="custom">Tùy chỉnh</option>
        </Select>
      </Field>
      {xuStakePreset === 'custom' && (
        <Field id={`${idPrefix}-xu-custom`} label="Số Xu tùy chỉnh (200–20.000)">
          <Input id={`${idPrefix}-xu-custom`} name="xuStakeCustom" type="number" min={200} max={20000} step={50} value={xuStakeCustom} onChange={event => setXuStakeCustom(event.target.value)} required />
        </Field>
      )}
    </>
  )
  return (
    <>
      <QueueStatus />
      <Modal
        open={Boolean(dialog)}
        onClose={close}
        title={
          dialog?.kind === 'play'
            ? `Chơi ${GAME_META[dialog.game].name}`
            : dialog?.kind === 'create'
              ? 'Tạo phòng cùng bạn'
              : 'Tham gia phòng'
        }
        description={dialog?.kind === 'play' ? 'Chọn cách bạn muốn bắt đầu.' : undefined}
      >
        {dialog?.kind === 'play' ? (
          <div className="play-options">
            <div className={`game-mini-art ${GAME_META[dialog.game].art}`}>
              <UsersRound size={17} />
              {GAME_META[dialog.game].people}
            </div>
            <Field id="queue-mode" label="Chế độ">
              <Select
                id="queue-mode"
                value={mode}
                onChange={(event) => setMode(event.target.value as typeof mode)}
              >
                <option value="CASUAL">Chơi vui · Không xếp hạng</option>
                <option value="RANKED" disabled={account?.isGuest}>
                  Ranked · Xếp hạng
                </option>
              </Select>
            </Field>
            {dialog.game === 'CHESS' && mode === 'RANKED' && <ChessPoolPicker value={pool} onChange={setPool} id="queue-chess-pool" />}
            {dialog.game === 'XIANGQI' && <XiangqiVariantPicker value={variant} onChange={setVariant} id="queue-xiangqi-variant" />}
            {dialog.game !== 'PICTIONARY' && mode === 'CASUAL' && xuStakeField('queue')}
            {account?.isGuest && (
              <p className="hint">
                <Link to="/login" onClick={close}>
                  Đăng nhập
                </Link>{' '}
                để chơi Ranked.
              </p>
            )}
            <Button
              busy={busy}
              onClick={() =>
                void run(async () => {
                  let partyCode: string | undefined
                  try {
                    partyCode = sessionStorage.getItem('multigame-party-code') ?? undefined
                  } catch {
                    /* Optional storage. */
                  }
                  if (dialog.game !== 'PICTIONARY' && mode === 'CASUAL' && !xuStakeValid) { setError('Mức cược Xu cần từ 200 đến 20.000.'); return }
                  const result = await command<{ waiting: boolean }>('matchmaking:join', {
                    game: dialog.game,
                    mode,
                    ...(dialog.game === 'CHESS' && mode === 'RANKED' ? { pool } : {}),
                    ...(dialog.game === 'XIANGQI' ? { variant } : {}),
                    ...(dialog.game !== 'PICTIONARY' && mode === 'CASUAL' ? { xuStake: resolveXuStake() } : {}),
                    partyCode
                  })
                  if (result.waiting) setQueue({ game: dialog.game, mode, since: Date.now(), ...(dialog.game === 'CHESS' && mode === 'RANKED' ? { pool } : {}), ...(dialog.game === 'XIANGQI' ? { variant } : {}), ...(dialog.game !== 'PICTIONARY' && mode === 'CASUAL' ? { xuStake: resolveXuStake() } : {}) })
                  setDialog(null)
                })
              }
            >
              <Search size={18} />
              Tìm trận nhanh
              <ArrowRight size={17} />
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDialog({ kind: 'create', game: dialog.game })}
            >
              <Plus size={18} />
              Tạo phòng riêng
            </Button>
          </div>
        ) : (
          dialog && (
            <form
              key={
                dialog.kind +
                ('code' in dialog ? (dialog.code ?? '') : '') +
                ('game' in dialog ? dialog.game : '')
              }
              onSubmit={(event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                const nick = nickname.trim() || account?.displayName || ''
                if (nick.length < 2 || nick.length > 24) {
                  setError('Tên chơi cần 2–24 ký tự.')
                  return
                }
                if (dialog.kind === 'create') {
                  const name = String(data.get('name') ?? '').trim()
                  if (!name || name.length > 80) {
                    setError('Nhập tên phòng từ 1–80 ký tự.')
                    return
                  }
                  const createMode = (['CHESS', 'CARO'].includes(createGame) ? 'CASUAL' : data.get('mode') as 'CASUAL' | 'RANKED') as 'CASUAL' | 'RANKED'
                  if (!['PICTIONARY', 'MEONO'].includes(createGame) && createMode === 'CASUAL' && !xuStakeValid) {
                    setError('Mức cược Xu cần từ 200 đến 20.000.')
                    return
                  }
                  void run(async () => {
                    await create({
                      nickname: nick,
                      name,
                      game: data.get('game') as GameKey,
                      visibility: data.get('visibility') as 'PUBLIC' | 'PRIVATE',
                      password: protect ? String(data.get('password') ?? '') : undefined,
                      settings: { mode: createMode,
                        ...(['CHESS', 'XIANGQI'].includes(createGame) ? { timeSeconds: Number(data.get('seconds')), increment: Number(data.get('increment')), turnSeconds: Number(data.get('turnSeconds')) } : {}),
                        ...(createGame === 'XIANGQI' ? { xiangqiVariant: variant } : {}),
                        ...(!['PICTIONARY', 'MEONO'].includes(createGame) && createMode === 'CASUAL' ? { xuStake: resolveXuStake() } : {}) }
                    })
                    setDialog(null)
                  })
                } else {
                  void run(async () => {
                    const joined = await join({
                      nickname: nick,
                      code: String(data.get('code')).trim().toUpperCase(),
                      password: dialog.password ? String(data.get('password') ?? '') : undefined,
                      spectator: data.has('spectator')
                    })
                    if (joined) setDialog(null)
                  })
                }
              }}
            >
              {account?.isGuest && (
                <Field id="nickname" label="Tên chơi của bạn">
                  <Input
                    id="nickname"
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value)}
                    minLength={2}
                    maxLength={24}
                    required
                  />
                </Field>
              )}
              {dialog.kind === 'create' ? (
                <>
                  <Field id="room-game" label="Trò chơi">
                    <Select id="room-game" name="game" value={createGame} onChange={event => { setCreateGame(event.target.value as GameKey); setRankedCreation(false) }}>
                      {Object.entries(GAME_META).map(([key, value]) => (
                        <option key={key} value={key}>
                          {value.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {createGame === 'XIANGQI' && <XiangqiVariantPicker value={variant} onChange={setVariant} id="create-xiangqi-variant" />}
                  {['CHESS', 'XIANGQI'].includes(createGame) && <RoomClockSettings key={createGame} clock={createGame === dialog.game ? dialog.clock : undefined} />}
                  {!['PICTIONARY', 'MEONO'].includes(createGame) && !rankedCreation && xuStakeField('create')}
                  {createGame === 'MEONO' && <small>2–5 người · Miễn phí · Không tính Elo</small>}
                  {createGame === 'UNO' && <small>{rankedCreation ? 'Xếp hạng cần đúng 4 người có tài khoản. Không đặt Xu.' : 'Hai người chơi sẽ đặt Xu. Khi có người thứ ba, hệ thống hoàn Xu đã giữ và bàn chơi chuyển sang miễn phí.'}</small>}
                  <Field id="room-name" label="Tên phòng">
                    <Input
                      id="room-name"
                      name="name"
                      placeholder="Ví dụ: Hội bạn cuối ngày"
                      maxLength={80}
                      required
                      autoFocus
                    />
                  </Field>
                  <details className="advanced-settings">
                    <summary>Tùy chọn phòng</summary>
                    <Field id="room-visibility" label="Hiển thị">
                      <Select
                        id="room-visibility"
                        name="visibility"
                        defaultValue={dialog.visibility ?? 'PUBLIC'}
                      >
                        <option value="PUBLIC">Công khai</option>
                        <option value="PRIVATE">Riêng tư · vào bằng mã</option>
                      </Select>
                    </Field>
                    <Field id="room-mode" label="Chế độ">
                      <Select key={createGame} id="room-mode" name="mode" defaultValue="CASUAL" onChange={event => setRankedCreation(event.target.value === 'RANKED')}>
                        <option value="CASUAL">Chơi vui</option>
                        {['PICTIONARY', 'XIANGQI', 'UNO'].includes(createGame) && <option value="RANKED" disabled={account?.isGuest}>
                          Ranked
                        </option>}
                      </Select>
                    </Field>
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={protect}
                        onChange={(event) => setProtect(event.target.checked)}
                      />
                      Thêm mật khẩu
                    </label>
                  </details>
                </>
              ) : (
                <>
                  <Field id="room-code" label="Mã phòng">
                    <Input
                      id="room-code"
                      name="code"
                      defaultValue={dialog.code ?? ''}
                      placeholder="Nhập mã 6 ký tự"
                      minLength={6}
                      maxLength={6}
                      required
                      autoFocus={!dialog.password}
                      autoComplete="off"
                      className="code-input"
                    />
                  </Field>
                  {dialog.password && (
                    <Field id="room-password" label="Mật khẩu phòng">
                      <Input
                        id="room-password"
                        name="password"
                        type="password"
                        maxLength={64}
                        required
                        autoComplete="off"
                        autoFocus
                      />
                    </Field>
                  )}
                </>
              )}
              {dialog.kind === 'create' && protect && (
                <Field id="room-password" label="Mật khẩu phòng">
                  <Input
                    id="room-password"
                    name="password"
                    type="password"
                    maxLength={64}
                    required
                    autoComplete="off"
                  />
                </Field>
              )}
              {dialog.kind === 'join' && (
                <label className="check-label">
                  <input type="checkbox" name="spectator" defaultChecked={dialog.spectator} />
                  Vào xem với vai trò khán giả
                </label>
              )}
              {error && (
                <p className="field-error" role="alert">
                  {error}
                </p>
              )}
              <div className="modal-actions">
                <Button variant="secondary" type="button" onClick={close}>
                  Hủy
                </Button>
                <Button busy={busy}>
                  {dialog.kind === 'create' ? 'Tạo phòng' : 'Vào phòng'}
                  <ArrowRight size={17} />
                </Button>
              </div>
            </form>
          )
        )}
        {dialog?.kind === 'play' && error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
      </Modal>
    </>
  )
}
