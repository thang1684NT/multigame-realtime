import { useState } from 'react'
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import type { VirtualAdaptiveTier, VirtualConfig, VirtualDashboard, VirtualGame, VirtualGameConfig } from '@multigame/contracts/admin'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { gameLabel } from '../labels'
import { VirtualProfiles } from './VirtualProfiles'
import { clockLabel, stakeLabel, virtualClocks, virtualElos, virtualGames, virtualPath } from './virtualRoomOptions'

const fields = [
  { key: 'waiting', label: 'Phòng chờ', min: 0, max: 50 },
  { key: 'exhibition', label: 'Phòng AI đấu AI', min: 0, max: 20 },
  { key: 'limit', label: 'Giới hạn phòng', min: 0, max: 80 },
  { key: 'minMinutes', label: 'Tối thiểu (phút)', min: 5, max: 240 },
  { key: 'maxMinutes', label: 'Tối đa (phút)', min: 5, max: 240 },
  { key: 'openPercent', label: 'Tỷ lệ cờ ngửa (%)', min: 0, max: 100 }
] as const

const maxTiers = 10
const maxPopulation = 1_000_000
const tierFields = [
  { key: 'maxOnline', label: 'Tối đa (người)', max: maxPopulation },
  { key: 'waitingPercent', label: 'Chờ (%)', max: 100 },
  { key: 'exhibitionPercent', label: 'AI đấu AI (%)', max: 100 }
] as const

function tierError(tiers: VirtualAdaptiveTier[]) {
  if (!tiers.length || tiers.length > maxTiers) return `Cần từ 1 đến ${maxTiers} ngưỡng trực tuyến.`
  for (const [index, tier] of tiers.entries()) {
    for (const { key, label, max } of tierFields) {
      if (!Number.isInteger(tier[key]) || tier[key] < 0 || tier[key] > max)
        return `Ngưỡng ${index + 1} · ${label} phải là số nguyên từ 0 đến ${max.toLocaleString('vi-VN')}.`
    }
    if (index && tier.maxOnline <= tiers[index - 1].maxOnline)
      return `Ngưỡng ${index + 1} phải lớn hơn ngưỡng ${index}.`
  }
}

function validate(config: VirtualGameConfig) {
  for (const { key, label, min, max } of fields) {
    const n = config[key]
    if (!Number.isInteger(n) || n < min || n > max) return `${label} phải là số nguyên từ ${min} đến ${max}.`
  }
  if (config.waiting + config.exhibition > config.limit) return 'Tổng hai mục tiêu tự động vượt giới hạn phòng.'
  if (config.minMinutes > config.maxMinutes) return 'Thời hạn tối đa phải bằng hoặc lớn hơn thời hạn tối thiểu.'
  const error = config.adaptiveTiers && tierError(config.adaptiveTiers)
  if (error) return config.adaptive ? error : `Bật chế độ thích ứng để sửa. ${error}`
  for (const [label, group] of Object.entries({ 'Đồng hồ': config.clocks, 'Elo': config.elos, 'Mức Xu': config.stakes })) {
    const weights = Object.values(group)
    if (weights.some(n => !Number.isInteger(n) || n < 0 || n > 100)) return `${label} cần trọng số nguyên từ 0 đến 100.`
    if (!weights.some(n => n > 0)) return `${label} cần ít nhất một trọng số lớn hơn 0.`
  }
}

function AdaptiveTiers({ config, tiers, online, onChange }: {
  config: VirtualGameConfig
  tiers: VirtualAdaptiveTier[]
  online: number
  onChange: (tiers: VirtualAdaptiveTier[]) => void
}) {
  const lastMax = tiers.at(-1)?.maxOnline ?? -1
  const error = tierError(tiers)
  const active = tiers.find(tier => online <= tier.maxOnline)
  const preview = (tier?: VirtualAdaptiveTier) => {
    const waiting = tier ? Math.round(config.waiting * tier.waitingPercent / 100) : 0
    const exhibition = tier ? Math.round(config.exhibition * tier.exhibitionPercent / 100) : 0
    return `${waiting} phòng chờ · ${exhibition} phòng AI đấu AI`
  }
  const canPreview = !error && Number.isInteger(config.waiting) && Number.isInteger(config.exhibition)
    && config.waiting >= 0 && config.waiting <= 50 && config.exhibition >= 0 && config.exhibition <= 20
  return (
    <div className="vr-tiers">
      <p className="vr-note">Nhập ngưỡng trực tuyến tăng dần. Mỗi tỷ lệ từ 0 đến 100% áp dụng riêng cho mục tiêu của loại phòng tương ứng.</p>
      <div className="vr-tier-preview" role="status">
        <strong>Xem trước · {online} người trực tuyến</strong>
        {canPreview ? preview(active) : 'Kiểm tra lại mục tiêu và ngưỡng trực tuyến.'}
      </div>
      {tiers.map((tier, index) => {
        const start = index ? tiers[index - 1].maxOnline + 1 : 0
        const current = !error && tier === active
        return (
          <fieldset key={index} className="vr-tier" aria-current={current || undefined}>
            <legend>Ngưỡng {index + 1}{current && ' · Hiện tại'}</legend>
            <div className="vr-fields">
              {tierFields.map(({ key, label, max }) => {
                const min = key === 'maxOnline' && Number.isInteger(start) ? Math.max(0, start) : 0
                const value = tier[key]
                return <label key={key}>{label}<span className="sr-only"> ngưỡng {index + 1}</span>
                  <input type="number" inputMode="numeric" required min={min} max={max}
                    aria-invalid={!Number.isInteger(value) || value < min || value > max}
                    value={Number.isNaN(value) ? '' : value}
                    onChange={e => onChange(tiers.map(item => item === tier ? { ...item, [key]: e.target.valueAsNumber } : item))} />
                </label>
              })}
            </div>
            <div className="vr-between">
              <small>{!error && `${start}–${tier.maxOnline} người`}{canPreview && ` · ${preview(tier)}`}</small>
              <Button type="button" variant="ghost" aria-label={`Xóa ngưỡng ${index + 1}`} disabled={tiers.length === 1}
                onClick={() => onChange(tiers.filter(item => item !== tier))}><Trash2 size={14} aria-hidden="true" /></Button>
            </div>
          </fieldset>
        )
      })}
      {!error && <div className="vr-tier vr-note" aria-current={!active || undefined}>
        Trên {lastMax} người{!active && ' · Hiện tại'} · {preview()}
      </div>}
      <Button type="button" variant="secondary" disabled={Boolean(error && tiers.length) || tiers.length >= maxTiers || lastMax >= maxPopulation}
        onClick={() => onChange([...tiers, { maxOnline: lastMax + 1, waitingPercent: 0, exhibitionPercent: 0 }])}>
        <Plus size={14} aria-hidden="true" />Thêm ngưỡng ({tiers.length}/{maxTiers})
      </Button>
    </div>
  )
}

function Weights({ label, options, weights, onChange }: {
  label: string
  options: { key: string; name: string }[]
  weights: Record<string, number>
  onChange: (key: string, value: number) => void
}) {
  const total = options.reduce((sum, { key }) => sum + (weights[key] || 0), 0)
  return (
    <fieldset className="vr-weights">
      <legend>{label}</legend>
      <div className="vr-fields">
        {options.map(({ key, name }) => {
          const weight = weights[key] ?? 0
          const share = total ? Math.round((weight || 0) * 1000 / total) / 10 : 0
          return <div key={key} className="vr-weight">
            <label>{name}
              <input type="number" min={0} max={100} required value={Number.isNaN(weight) ? '' : weight}
                onChange={e => onChange(key, e.target.valueAsNumber)} />
            </label>
            <div aria-hidden="true"><progress max={100} value={Math.max(0, share)} />{share.toLocaleString('vi-VN')}%</div>
          </div>
        })}
      </div>
    </fieldset>
  )
}

function GameSettings({ game, config, data, update }: {
  game: VirtualGame
  config: VirtualGameConfig
  data: VirtualDashboard
  update: (patch: Partial<VirtualGameConfig>) => void
}) {
  const dialog = useDialog()
  const restore = async () => {
    if (await dialog.confirm(`Khôi phục cấu hình mặc định cho ${gameLabel(game)} trong bản nháp?`)) update(data.defaults.games[game])
  }
  const tiers = config.adaptiveTiers ?? data.defaults.games[game].adaptiveTiers ?? []
  return (
    <div className="vr-settings-grid">
      <section className="surface admin-section">
        <div className="admin-section-heading vr-between">
          <h2>Mục tiêu {gameLabel(game)}</h2>
          <Button type="button" variant="secondary" onClick={restore}><RotateCcw size={14} />Khôi phục mặc định</Button>
        </div>
        <div className="vr-fields vr-limits">
          {fields.map(({ key, label, min, max }) => (key !== 'openPercent' || game === 'XIANGQI') && (
            <label key={key}>{label}
              <input type="number" min={min} max={max} required value={Number.isNaN(config[key]) ? '' : config[key]}
                onChange={e => update({ [key]: e.target.valueAsNumber })} />
            </label>
          ))}
        </div>
        <p className="vr-note">Phòng chờ tối đa 50, AI đấu AI tối đa 20. Giới hạn 0–80 gồm cả phòng thủ công. Thời hạn từ 5 đến 240 phút.
          {game === 'XIANGQI' && Number.isFinite(config.openPercent) && ` Cờ úp chiếm ${100 - config.openPercent}%.`}
        </p>
        <label className="vr-check"><input type="checkbox" checked={config.allowSpectators}
          onChange={e => update({ allowSpectators: e.target.checked })} />Cho phép khán giả</label>
        <label className="vr-check"><input type="checkbox" checked={config.adaptive}
          onChange={e => update({ adaptive: e.target.checked })} />Chế độ thích ứng</label>
        {config.adaptive && <AdaptiveTiers config={config} tiers={tiers} online={data.online}
          onChange={adaptiveTiers => update({ adaptiveTiers })} />}
      </section>
      <section className="surface admin-section">
        <h2>Phân bổ ngẫu nhiên</h2>
        <p className="vr-note">Nhập trọng số từ 0 đến 100. Đặt 0 để bỏ qua lựa chọn. Tỷ lệ bên dưới được tính riêng cho từng nhóm.</p>
        <Weights label="Đồng hồ" weights={config.clocks} options={virtualClocks.map(key => ({ key, name: clockLabel(key) }))}
          onChange={(key, value) => update({ clocks: { ...config.clocks, [key]: value } })} />
        <Weights label="Elo AI" weights={config.elos} options={virtualElos.map(elo => ({ key: String(elo), name: `${elo} Elo` }))}
          onChange={(key, value) => update({ elos: { ...config.elos, [key]: value } })} />
        <Weights label="Mức Xu" weights={config.stakes} options={[0, ...data.presets].map(stake => ({ key: String(stake), name: stakeLabel(stake) }))}
          onChange={(key, value) => update({ stakes: { ...config.stakes, [key]: value } })} />
      </section>
    </div>
  )
}

export function VirtualSettings({ data, tab, refresh }: { data: VirtualDashboard; tab: string; refresh: () => Promise<void> }) {
  const action = useAction()
  const dialog = useDialog()
  const [game, setGame] = useState<VirtualGame>('CHESS')
  const [draft, setDraft] = useState<VirtualConfig | null>(null)
  // Polling should update the live counts, but a draft must keep its original revision.
  const config = draft ?? data.config
  const stale = config.revision !== data.config.revision
  const errors = virtualGames.map(key => ({ key, error: validate(config.games[key]) })).filter(item => item.error)
  const change = (patch: Partial<VirtualConfig>) => {
    action.setError('')
    setDraft({ ...config, ...patch })
  }
  const discard = async () => {
    if (await dialog.confirm('Bỏ mọi thay đổi chưa lưu về phòng tự động và hồ sơ AI?')) {
      action.setError('')
      setDraft(null)
      await refresh()
    }
  }
  const save = async () => {
    if (!draft || stale || errors.length || action.busy) return
    await action.run(async () => {
      await platformApi(`${virtualPath}/config`, draft, 'PUT')
      await refresh()
      setDraft(null)
      toast('Đã lưu cấu hình phòng ảo và hồ sơ AI.')
    })
  }
  return (
    <div data-admin-dirty={Boolean(draft)} hidden={tab !== 'auto' && tab !== 'profiles'}>
      <fieldset className="vr-config" disabled={action.busy}>
        <div role="tabpanel" id="vr-panel-auto" aria-labelledby="vr-tab-auto" hidden={tab !== 'auto'}>
          <div className="admin-range-tabs vr-games" role="group" aria-label="Cấu hình theo trò chơi">
            {virtualGames.map(key => <button type="button" key={key} className={key === game ? 'active' : ''}
              aria-pressed={game === key} onClick={() => setGame(key)}>{gameLabel(key)}</button>)}
          </div>
          <GameSettings game={game} data={data} config={config.games[game]}
            update={patch => change({ games: { ...config.games, [game]: { ...config.games[game], ...patch } } })} />
        </div>
        <div role="tabpanel" id="vr-panel-profiles" aria-labelledby="vr-tab-profiles" hidden={tab !== 'profiles'}>
          {tab === 'profiles' && <VirtualProfiles profiles={config.profiles} rooms={data.rooms} onChange={profiles => change({ profiles })} />}
        </div>
      </fieldset>
      <div className="surface vr-save vr-between">
        <div aria-live="polite">
          {stale ? <span className="field-error">Đã có phiên bản mới. Bỏ bản nháp để tải cấu hình mới nhất.</span>
            : <span>{draft ? 'Có thay đổi chưa lưu' : 'Đã đồng bộ'} · Phiên bản {config.revision}</span>}
          {errors.map(({ key, error }) => <div className="field-error" key={key}>{gameLabel(key)} · {error}</div>)}
          {action.error && <div className="field-error" role="alert">{action.error}</div>}
        </div>
        <div className="admin-inline-actions">
          {draft && <Button variant="ghost" disabled={action.busy} onClick={discard}>Bỏ bản nháp</Button>}
          <Button disabled={!draft || stale || errors.length > 0} busy={action.busy} onClick={save}><Save size={15} />Lưu cấu hình</Button>
        </div>
      </div>
    </div>
  )
}
