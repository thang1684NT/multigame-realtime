import type { ActiveRoom, RoomSettings as Settings } from '@multigame/contracts'
import { KeyRound, LockKeyhole, Save } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Field, Input, Select } from '../../../components/ui/Field'
import { GAME_META } from '../../../constants/games'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { toast } from '../../../stores/feedback.store'
import { CHESS_POOLS, type ChessPool } from '@multigame/contracts/chess'
import { XIANGQI_VARIANTS, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { useRoomActions } from '../hooks/useRoomActions'
export function RoomSettings({ room }: { room: ActiveRoom }) {
  const [tab, setTab] = useState('game'),
    [passwordMode, setPasswordMode] = useState('KEEP'),
    [selectedGame, setSelectedGame] = useState(room.game),
    action = useRoomActions()
  const catalog = useApiQuery<{ wordSets: Array<{ key: string; count: number }> }>(
    'catalog',
    '/catalog'
  )
  const active = Boolean(
    (room.caroState && !room.caroState.winner) ||
    (room.chessState && !room.chessState.winner) ||
    (room.xiangqiState && !room.xiangqiState.winner) ||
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
              mode: data.get('mode') as Settings['mode'],
              turnSeconds: Number(data.get('turnSeconds')),
              timeSeconds: Number(data.get('seconds')),
              increment: Number(data.get('increment')),
              readyRequired: data.has('ready'),
              allowSpectators: data.has('spectators'),
              allowUndo: data.has('undo'),
              wordSetKey: String(data.get('words') ?? '') || undefined,
              roundSeconds: Number(data.get('roundSeconds') ?? 80)
            }
            if (data.get('game') === 'CHESS' && settings.mode === 'RANKED')
              settings.chessPool = String(data.get('chessPool') ?? 'BLITZ') as ChessPool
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
              <Select id="settings-game" name="game" value={selectedGame} onChange={event => setSelectedGame(event.target.value as ActiveRoom['game'])}>
                {Object.entries(GAME_META).map(([key, meta]) => (
                  <option value={key} key={key}>
                    {meta.name}
                  </option>
                ))}
              </Select>
            </Field>
            {selectedGame === 'CHESS' && <Field id="settings-chess-pool" label="Thể thức xếp hạng cờ vua">
              <Select id="settings-chess-pool" name="chessPool" defaultValue={room.settings?.chessPool ?? 'BLITZ'}>
                {Object.entries(CHESS_POOLS).map(([key, preset]) => <option value={key} key={key}>{preset.label} {preset.clock}</option>)}
              </Select>
            </Field>}
            {selectedGame === 'XIANGQI' && <Field id="settings-xiangqi-variant" label="Biến thể cờ tướng"><Select id="settings-xiangqi-variant" name="xiangqiVariant" defaultValue={room.settings?.xiangqiVariant ?? 'OPEN'}>
              {Object.entries(XIANGQI_VARIANTS).map(([key, variant]) => <option value={key} key={key}>{variant.label}</option>)}
            </Select></Field>}
            <div className="form-grid">
              <Field id="settings-mode" label="Chế độ">
                <Select
                  id="settings-mode"
                  name="mode"
                  defaultValue={room.settings?.mode ?? 'CASUAL'}
                >
                  <option value="CASUAL">Chơi vui</option>
                  <option value="RANKED">Xếp hạng</option>
                </Select>
              </Field>
              <Field id="settings-time" label="Đồng hồ">
                <Select
                  id="settings-time"
                  name="seconds"
                  defaultValue={room.settings?.timeSeconds ?? 300}
                >
                  <option value={-1}>Không đồng hồ</option>
                  <option value={60}>1 phút</option>
                  <option value={180}>3 phút</option>
                  <option value={300}>5 phút</option>
                  <option value={600}>10 phút</option>
                  <option value={1200}>20 phút</option>
                </Select>
              </Field>
              <Field id="settings-turn" label="Thời gian mỗi lượt">
                <Select
                  id="settings-turn"
                  name="turnSeconds"
                  defaultValue={room.settings?.turnSeconds ?? 30}
                >
                  <option value={15}>15 giây</option>
                  <option value={30}>30 giây</option>
                  <option value={60}>60 giây</option>
                  <option value={120}>120 giây</option>
                </Select>
              </Field>
              <Field id="settings-increment" label="Cộng giây sau nước đi">
                <Select
                  id="settings-increment"
                  name="increment"
                  defaultValue={room.settings?.increment ?? 0}
                >
                  <option value={0}>0 giây</option>
                  <option value={2}>2 giây</option>
                  <option value={5}>5 giây</option>
                </Select>
              </Field>
            </div>
            {selectedGame === 'CHESS' && <p className="muted">Cờ vua xếp hạng dùng đồng hồ của thể thức đã chọn, không tự bỏ lượt hoặc đi hộ. Chơi vui dùng cài đặt tổng thời gian và thời gian mỗi lượt.</p>}
            {selectedGame === 'XIANGQI' && <p className="hint">Cờ tướng xếp hạng cố định 20 phút/người, không cộng giờ, tối đa 60 giây/lượt. Hết một trong hai đồng hồ là thua.</p>}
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
            <label className="check-label">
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
            </details>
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
