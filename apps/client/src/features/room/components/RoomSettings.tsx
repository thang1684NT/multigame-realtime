import type { ActiveRoom, RoomSettings as Settings } from '@multigame/contracts'
import { KeyRound, LockKeyhole, Save } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Field, Input, Select } from '../../../components/ui/Field'
import { GAME_META } from '../../../constants/games'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { toast } from '../../../stores/feedback.store'
import { XIANGQI_VARIANTS, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { useRoomActions } from '../hooks/useRoomActions'
import { RoomClockSettings } from './RoomClockSettings'
export function RoomSettings({ room }: { room: ActiveRoom }) {
  const [tab, setTab] = useState('game'),
    [selectedGame, setSelectedGame] = useState(room.game),
    [rankedUno, setRankedUno] = useState(room.settings?.mode === 'RANKED'),
    [passwordMode, setPasswordMode] = useState('KEEP'),
    action = useRoomActions()
  const catalog = useApiQuery<{ wordSets: Array<{ key: string; count: number }> }>(
    'catalog',
    '/catalog'
  )
  const active = Boolean(
    (room.caroState && !room.caroState.winner) ||
    (room.chessState && !room.chessState.winner) ||
    (room.xiangqiState && !room.xiangqiState.winner) ||
    room.unoState?.status === 'PLAYING' ||
    (room.meoState && room.meoState.phase !== 'over') ||
    room.pictionaryState?.status === 'DRAWING'
  )
  if (room.matchmakingManaged) return <p className="hint">Phòng xếp hạng dùng cấu hình cố định của hệ thống. Kết thúc ván để tìm đối thủ mới.</p>
  return (
    <div>
      <div className="segmented-tabs">
        <button className={tab === 'game' ? 'active' : ''} onClick={() => setTab('game')}>
          Trò chơi
        </button>
        <button className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}>
          <LockKeyhole size={15} />
          Bảo mật
        </button>
      </div>
      {tab === 'security' ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            void action.run(async () => {
              await action.command('room:security', {
                code: room.code,
                locked: data.has('locked'),
                ...(passwordMode === 'SET'
                  ? { password: String(data.get('password')) }
                  : passwordMode === 'REMOVE'
                    ? { password: null }
                    : {})
              })
              setPasswordMode('KEEP')
              toast('Đã cập nhật bảo mật phòng.')
            })
          }}
        >
          <label className="setting-row">
            <LockKeyhole />
            <span>
              <strong>Khóa phòng</strong>
              <small>Chặn người mới; thành viên hiện tại vẫn reconnect được.</small>
            </span>
            <input type="checkbox" name="locked" defaultChecked={room.settings?.locked ?? false} />
          </label>
          <Field id="password-action" label="Mật khẩu">
            <Select
              id="password-action"
              value={passwordMode}
              onChange={(event) => setPasswordMode(event.target.value)}
            >
              <option value="KEEP">
                {room.hasPassword ? 'Giữ mật khẩu hiện tại' : 'Chưa đặt mật khẩu'}
              </option>
              <option value="SET">{room.hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}</option>
              {room.hasPassword && <option value="REMOVE">Xóa mật khẩu</option>}
            </Select>
          </Field>
          {passwordMode === 'SET' && (
            <Field id="security-password" label="Mật khẩu mới">
              <Input
                id="security-password"
                name="password"
                type="password"
                required
                minLength={1}
                maxLength={64}
                autoComplete="off"
              />
            </Field>
          )}
          <Button busy={action.busy}>
            <KeyRound size={17} />
            Lưu bảo mật
          </Button>
        </form>
      ) : (
        <form
          key={room.game}
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const settings: Partial<Settings> = {
              mode: ['CHESS', 'CARO'].includes(selectedGame) ? 'CASUAL' : data.get('mode') as Settings['mode'],
              turnSeconds: Number(data.get('turnSeconds') ?? 30),
              timeSeconds: Number(data.get('seconds') ?? 300),
              increment: Number(data.get('increment')),
              readyRequired: data.has('ready'),
              allowSpectators: data.has('spectators'),
              allowUndo: data.has('undo'),
              wordSetKey: String(data.get('words') ?? '') || undefined,
              roundSeconds: Number(data.get('roundSeconds') ?? 80),
              pictionaryLaps: Number(data.get('laps') ?? 1),
              pictionaryLevel: (String(data.get('level') ?? '') || undefined) as Settings['pictionaryLevel']
            }
            if (data.get('game') === 'XIANGQI') settings.xiangqiVariant = String(data.get('xiangqiVariant') ?? 'OPEN') as XiangqiVariant
            void action.run(async () => {
              await action.command('room:configure', {
                code: room.code,
                game: data.get('game'),
                settings
              })
              toast('Đã lưu cấu hình phòng.')
            })
          }}
        >
          <fieldset disabled={active || action.busy || room.matchmakingManaged}>
            <Field id="settings-game" label="Trò chơi">
              <Select id="settings-game" name="game" value={selectedGame} onChange={event => { setSelectedGame(event.target.value as ActiveRoom['game']); setRankedUno(room.settings?.mode === 'RANKED') }}>
                {Object.entries(GAME_META).map(([key, meta]) => (
                  <option value={key} key={key}>
                    {meta.name}
                  </option>
                ))}
              </Select>
            </Field>
            {selectedGame === 'XIANGQI' && <Field id="settings-xiangqi-variant" label="Biến thể cờ tướng"><Select id="settings-xiangqi-variant" name="xiangqiVariant" defaultValue={room.settings?.xiangqiVariant ?? 'OPEN'}>
              {Object.entries(XIANGQI_VARIANTS).map(([key, variant]) => <option value={key} key={key}>{variant.label}</option>)}
            </Select></Field>}
            <div className="form-grid" key={`general-${selectedGame}`}>
              <Field id="settings-mode" label="Chế độ">
                <Select
                  id="settings-mode"
                  key={selectedGame}
                  name="mode"
                  onChange={event => setRankedUno(event.target.value === 'RANKED')}
                  defaultValue={['CHESS', 'CARO'].includes(selectedGame) ? 'CASUAL' : room.settings?.mode ?? 'CASUAL'}
                >
                  <option value="CASUAL">Chơi vui</option>
                  {['PICTIONARY', 'XIANGQI', 'UNO'].includes(selectedGame) && <option value="RANKED">Xếp hạng</option>}
                </Select>
              </Field>
              {!['CHESS', 'XIANGQI', 'UNO', 'MEONO'].includes(selectedGame) && <Field id="settings-time" label="Đồng hồ">
                <Select
                  id="settings-time"
                  name="seconds"
                  defaultValue={selectedGame === room.game ? room.settings?.timeSeconds ?? 300 : 300}
                >
                  <option value={-1}>Không đồng hồ</option>
                  <option value={60}>1 phút</option>
                  <option value={180}>3 phút</option>
                  <option value={300}>5 phút</option>
                  <option value={600}>10 phút</option>
                  <option value={1200}>20 phút</option>
                </Select>
              </Field>}
              {!['CHESS', 'XIANGQI'].includes(selectedGame) && !(selectedGame === 'UNO' && rankedUno) && <Field id="settings-turn" label="Thời gian mỗi lượt">
                <Select
                  id="settings-turn"
                  name="turnSeconds"
                  defaultValue={selectedGame === room.game ? room.settings?.turnSeconds || 30 : 30}
                >
                  <option value={15}>15 giây</option>
                  <option value={30}>30 giây</option>
                  <option value={60}>60 giây</option>
                  <option value={120}>120 giây</option>
                </Select>
              </Field>}
              {selectedGame === 'UNO' && rankedUno && <p className="hint">4 người có tài khoản · 30 giây/lượt · Không đặt Xu</p>}
              {!['CHESS', 'XIANGQI', 'UNO', 'MEONO'].includes(selectedGame) && <Field id="settings-increment" label="Cộng giây sau nước đi">
                <Select
                  id="settings-increment"
                  name="increment"
                  defaultValue={selectedGame === room.game ? room.settings?.increment ?? 0 : 0}
                >
                  <option value={0}>0 giây</option>
                  <option value={2}>2 giây</option>
                  <option value={5}>5 giây</option>
                </Select>
              </Field>}
            </div>
            {['CHESS', 'XIANGQI'].includes(selectedGame) && <RoomClockSettings key={selectedGame} clock={selectedGame === room.game ? room.settings : undefined} />}
            {['CHESS', 'XIANGQI'].includes(selectedGame) && <p className="hint">Cờ nhanh 20+0 dùng luật hệ thống: tối đa 60 giây/nước. Siêu chớp, cờ chớp và cờ tiêu chuẩn không giới hạn mỗi nước. Có thể đặt giới hạn riêng trong Tùy chỉnh.</p>}
            <label className="check-label">
              <input type="checkbox" name="ready" defaultChecked={room.settings?.readyRequired} />
              Yêu cầu sẵn sàng
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                name="spectators"
                defaultChecked={room.settings?.allowSpectators ?? true}
              />
              Cho phép khán giả
            </label>
            {selectedGame !== 'UNO' && selectedGame !== 'MEONO' && <><label className="check-label">
              <input type="checkbox" name="undo" defaultChecked={room.settings?.allowUndo} />
              Cho phép đề nghị đi lại Caro chơi vui
            </label>
            <details className="advanced-settings">
              <summary>Tùy chọn Pictionary</summary>
              <Field id="settings-words" label="Bộ từ">
                <Select
                  id="settings-words"
                  name="words"
                  defaultValue={room.settings?.wordSetKey ?? ''}
                >
                  <option value="">Tất cả chủ đề</option>
                  {catalog.data?.wordSets.map((item) => (
                    <option value={item.key} key={item.key}>
                      {item.key} ({item.count} từ)
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="settings-level" label="Độ khó (khi không chọn bộ từ)">
                <Select id="settings-level" name="level" defaultValue={room.settings?.pictionaryLevel ?? ''}>
                  <option value="">Trộn mọi mức</option>
                  <option value="easy">Dễ</option>
                  <option value="medium">Vừa</option>
                  <option value="hard">Khó</option>
                </Select>
              </Field>
              <Field id="settings-laps" label="Số lượt vẽ mỗi người">
                <Select id="settings-laps" name="laps" defaultValue={room.settings?.pictionaryLaps ?? 1}>
                  <option value={1}>1 lượt</option>
                  <option value={2}>2 lượt</option>
                  <option value={3}>3 lượt</option>
                </Select>
              </Field>
              <Field id="settings-round" label="Thời gian mỗi vòng (giây)">
                <Input
                  id="settings-round"
                  name="roundSeconds"
                  type="number"
                  min={30}
                  max={180}
                  defaultValue={room.settings?.roundSeconds ?? 80}
                />
              </Field>
            </details></>}
            <Button busy={action.busy}>
              <Save size={17} />
              Lưu cấu hình
            </Button>
          </fieldset>
          {active && (
            <p className="hint">
              Cấu hình game có thể đổi sau khi ván kết thúc. Bạn vẫn đổi được bảo mật.
            </p>
          )}
        </form>
      )}
      {action.error && (
        <p className="field-error" role="alert">
          {action.error}
        </p>
      )}
    </div>
  )
}
