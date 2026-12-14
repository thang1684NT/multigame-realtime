import { useEffect, useState } from 'react'
import { Coins, Download, RefreshCw } from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { queryClient } from '../../../lib/query-client'
import { toast } from '../../../stores/feedback.store'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import { formatCoins } from '../../cosmetics/constants'
import { formatCompactCoins } from '../../xu/hooks'
import { AdminHeading, Pagination, dateTime } from './AdminShared'

type Finance = {
  available: number; held: number; systemBalance: number; rakeCollected: number; houseGranted: number
  minted: { newbie: number; daily: number; exchangeIn: number; admin: number; total: number }
  skinSpent: number; adminBurned: number; conservationGap: number
  stakes: { pending: number; heldActive: number; settled: number; refunded: number; cancelled: number }
  series: Array<{ date: string; minted: number; rake: number; skinSpent: number }>
}
type StakeRow = {
  id: string; roomCode: string; matchId: string | null; game: string; stake: number; status: string
  rakeBps: number; winnerId: string | null; payout: number | null; rakeAmount: number; createdAt: string; settledAt: string | null
  playerA: { id: string; displayName: string; username: string | null }
  playerB: { id: string; displayName: string; username: string | null }
}
type StakePage = { items: StakeRow[]; total: number; page: number; pageSize: number; pageCount: number }
type LedgerRow = { id: string; kind: string; amount: number; balanceAfter: number; reason: string; accountId: string | null; matchStakeId: string | null; createdAt: string }
type LedgerPage = { items: LedgerRow[]; total: number; page: number; pageSize: number; pageCount: number }
type XuConfig = {
  xuPerVang: number; rakeBps: number; minStake: number; maxStake: number; presets: number[]
  newbieGrant: number; dailyGrant: number; exchangeEnabled: boolean; dailyEnabled: boolean
}
type FarmPair = {
  loserId: string; winnerId: string; count: number; transferred: number
  loser: { id: string; displayName: string; username: string | null } | null
  winner: { id: string; displayName: string; username: string | null } | null
}

const TABS = [
  { key: 'overview', label: 'Tổng quan' },
  { key: 'stakes', label: 'Lượt cược' },
  { key: 'ledger', label: 'Sổ quỹ hệ thống' },
  { key: 'farm', label: 'Chống farm' },
  { key: 'config', label: 'Cấu hình' }
] as const
type TabKey = typeof TABS[number]['key']
const GAME_LABELS: Record<string, string> = { CARO: 'Caro', CHESS: 'Cờ vua', XIANGQI: 'Cờ tướng', UNO: 'MỘT!' }
const DEFAULT_PAGE_SIZE = 20

function playerName(person: { displayName: string; username: string | null }) {
  return person.username ? `${person.displayName} (@${person.username})` : person.displayName
}

export default function AdminXuFinance() {
  const [tab, setTab] = useState<TabKey>('overview')
  const action = useAction()
  const [days, setDays] = useState(14)
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [gameFilter, setGameFilter] = useState('')
  const [refundTarget, setRefundTarget] = useState<StakeRow | null>(null)
  const [refundReason, setRefundReason] = useState('')
  const [busyId, setBusyId] = useState('')

  const finance = useApiQuery<Finance>('admin-xu-finance', `/admin/xu/finance?days=${days}`, tab === 'overview')
  const stakesQuery = `/admin/xu/stakes?page=${page}&pageSize=${DEFAULT_PAGE_SIZE}${statusFilter ? `&status=${statusFilter}` : ''}${gameFilter ? `&game=${gameFilter}` : ''}`
  const stakes = useApiQuery<StakePage>('admin-xu-stakes', stakesQuery, tab === 'stakes')
  const ledger = useApiQuery<LedgerPage>('admin-xu-ledger', `/admin/xu/system-ledger?page=${page}&pageSize=${DEFAULT_PAGE_SIZE}`, tab === 'ledger')
  const farm = useApiQuery<{ pairs: FarmPair[] }>('admin-xu-farm', '/admin/xu/farm-pairs?limit=20', tab === 'farm')
  const config = useApiQuery<XuConfig>('admin-xu-config', '/admin/xu/config', tab === 'config')

  const refresh = async () => Promise.all(['admin-xu-finance', 'admin-xu-stakes', 'admin-xu-ledger', 'admin-xu-farm', 'admin-xu-config', 'admin-wallet-xu']
    .map(key => queryClient.invalidateQueries({ queryKey: [key] })))

  const refund = async () => {
    if (!refundTarget || refundReason.trim().length < 3) return
    setBusyId(refundTarget.id)
    try {
      const result = await platformApi<{ status: string; replayed: boolean }>(`/admin/xu/stakes/${refundTarget.id}/refund`, { reason: refundReason.trim(), requestId: crypto.randomUUID() })
      await refresh()
      toast(result.replayed ? 'Lượt cược này đã được xử lý trước đó.' : 'Đã hoàn cược cho cả hai người chơi.')
      setRefundTarget(null); setRefundReason('')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Không hoàn cược được.', 'error')
    } finally { setBusyId('') }
  }

  const exportCsv = async () => {
    try {
      const result = await platformApi<{ filename: string; csv: string }>('/admin/xu/system-ledger/export')
      const url = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url; link.download = result.filename; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast('Đã xuất sổ quỹ hệ thống.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Không xuất được dữ liệu.', 'error')
    }
  }

  const submitGrant = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void action.run(async () => {
      const result = await platformApi<{ xuBalance: number; systemBalance: number }>('/admin/xu/house-grant', {
        accountId: String(data.get('accountId') ?? '').trim(),
        amount: Number(data.get('amount')),
        reason: String(data.get('reason') ?? '').trim(),
        requestId: crypto.randomUUID()
      })
      await refresh()
      toast(`Đã tặng Xu từ quỹ. Số dư người nhận: ${formatCoins(result.xuBalance)} Xu · Quỹ còn: ${formatCoins(result.systemBalance)} Xu.`)
      event.currentTarget.reset()
    })
  }

  return (
    <>
      <AdminHeading title="Tài chính Xu" description="Quỹ hệ thống thu phí cược, tổng phát hành Xu và mọi lượt đặt cược trong chế độ chơi thường." action={
        <Button variant="secondary" onClick={() => void refresh()}><RefreshCw size={15} />Tải lại</Button>
      } />
      <div className="admin-detail-tabs" role="tablist" aria-label="Mục tài chính Xu">
        {TABS.map(item => (
          <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} className={tab === item.key ? 'admin-detail-tab active' : 'admin-detail-tab'}
            onClick={() => { setTab(item.key); setPage(1) }}>
            {item.label}
          </button>
        ))}
      </div>
      {action.error && <p role="alert" className="field-error">{action.error}</p>}

      {tab === 'overview' && (
        <>
          <div className="admin-field-row">
            <Field id="xu-finance-days" label="Số ngày biểu đồ">
              <Select id="xu-finance-days" value={days} onChange={event => setDays(Number(event.target.value))}>
                {[7, 14, 30, 90].map(value => <option key={value} value={value}>{value} ngày</option>)}
              </Select>
            </Field>
          </div>
          {finance.isLoading ? <Loading label="Đang tải tài chính Xu…" /> : finance.error ? <ErrorState message={finance.error.message} retry={() => void finance.refetch()} /> : finance.data && (
            <>
              <div className="admin-kpi-grid">
                <div className="admin-kpi"><div><span>Xu lưu hành (số dư người chơi)</span></div><strong>{formatCoins(finance.data.available)}</strong></div>
                <div className="admin-kpi"><div><span>Đang khóa trong trận</span></div><strong>{formatCoins(finance.data.held)}</strong></div>
                <div className="admin-kpi"><div><span>Quỹ hệ thống</span></div><strong>{formatCoins(finance.data.systemBalance)}</strong></div>
                <div className="admin-kpi"><div><span>Phí đã thu</span></div><strong>{formatCoins(finance.data.rakeCollected)}</strong></div>
                <div className="admin-kpi"><div><span>Đã phát hành</span></div><strong>{formatCoins(finance.data.minted.total)}</strong></div>
                <div className="admin-kpi"><div><span>Chi mua skin bằng Xu</span></div><strong>{formatCoins(finance.data.skinSpent)}</strong></div>
                <div className="admin-kpi"><div><span>Admin đã thu hồi</span></div><strong>{formatCoins(finance.data.adminBurned)}</strong></div>
                <div className="admin-kpi"><div><span>Cân bằng sổ sách</span></div><strong>{finance.data.conservationGap === 0 ? 'Khớp 0' : `Lệch ${formatCoins(finance.data.conservationGap)}`}</strong></div>
              </div>
              <section className="surface admin-table-panel">
                <div className="admin-section-heading padded"><h2>Phát hành theo nguồn</h2></div>
                <div className="admin-table-scroll"><table className="admin-table admin-summary-table">
                  <thead><tr><th>Nguồn</th><th>Số Xu</th></tr></thead>
                  <tbody>
                    <tr><td>Quà tân thủ</td><td>{formatCoins(finance.data.minted.newbie)}</td></tr>
                    <tr><td>Điểm danh hằng ngày</td><td>{formatCoins(finance.data.minted.daily)}</td></tr>
                    <tr><td>Đổi từ Vàng</td><td>{formatCoins(finance.data.minted.exchangeIn)}</td></tr>
                    <tr><td>Admin cấp (điều chỉnh)</td><td>{formatCoins(finance.data.minted.admin)}</td></tr>
                    <tr><td>Quỹ đã tặng khuyến mãi</td><td>{formatCoins(finance.data.houseGranted)}</td></tr>
                  </tbody>
                </table></div>
              </section>
              <section className="surface admin-table-panel">
                <div className="admin-section-heading padded"><h2>Lượt cược</h2></div>
                <div className="admin-table-scroll"><table className="admin-table admin-summary-table">
                  <thead><tr><th>Trạng thái</th><th>Số lượt</th></tr></thead>
                  <tbody>
                    <tr><td>Đang chờ một phía đặt</td><td>{finance.data.stakes.pending}</td></tr>
                    <tr><td>Đang khóa (đang chơi)</td><td>{finance.data.stakes.heldActive}</td></tr>
                    <tr><td>Đã thanh toán</td><td>{finance.data.stakes.settled}</td></tr>
                    <tr><td>Đã hoàn</td><td>{finance.data.stakes.refunded}</td></tr>
                    <tr><td>Đã hủy trước trận</td><td>{finance.data.stakes.cancelled}</td></tr>
                  </tbody>
                </table></div>
              </section>
              <section className="surface admin-table-panel">
                <div className="admin-section-heading padded"><h2>Biến động {days} ngày gần nhất</h2></div>
                <div className="admin-table-scroll"><table className="admin-table admin-summary-table">
                  <thead><tr><th>Ngày</th><th>Phát hành</th><th>Phí thu vào quỹ</th><th>Chi mua skin</th></tr></thead>
                  <tbody>{finance.data.series.map(row => (
                    <tr key={row.date}><td>{row.date}</td><td>{formatCoins(row.minted)}</td><td>{formatCoins(row.rake)}</td><td>{formatCoins(row.skinSpent)}</td></tr>
                  ))}</tbody>
                </table></div>
              </section>
            </>
          )}
        </>
      )}

      {tab === 'stakes' && (
        <section className="surface admin-table-panel">
          <div className="admin-section-heading padded">
            <h2>Lượt đặt cược</h2>
            <div className="admin-inline-actions">
              <Field id="xu-stake-status" label="Trạng thái">
                <Select id="xu-stake-status" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1) }}>
                  <option value="">Tất cả</option>
                  {['PENDING', 'HELD', 'SETTLED', 'REFUNDED', 'CANCELLED'].map(value => <option key={value} value={value}>{value}</option>)}
                </Select>
              </Field>
              <Field id="xu-stake-game" label="Game">
                <Select id="xu-stake-game" value={gameFilter} onChange={event => { setGameFilter(event.target.value); setPage(1) }}>
                  <option value="">Tất cả</option>
                  {Object.entries(GAME_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </Field>
            </div>
          </div>
          {stakes.isLoading ? <Loading /> : stakes.error ? <ErrorState message={stakes.error.message} retry={() => void stakes.refetch()} /> : !stakes.data?.items.length ? <EmptyState title="Chưa có lượt cược nào" /> : (
            <>
              <div className="admin-table-scroll"><table className="admin-table">
                <thead><tr><th>Thời gian</th><th>Phòng / Game</th><th>Người chơi</th><th>Cược</th><th>Trạng thái</th><th>Kết quả</th><th /></tr></thead>
                <tbody>{stakes.data.items.map(stake => (
                  <tr key={stake.id}>
                    <td className="muted">{dateTime(stake.createdAt)}</td>
                    <td>{stake.roomCode}<br /><span className="muted">{GAME_LABELS[stake.game] ?? stake.game}</span></td>
                    <td>{playerName(stake.playerA)}<br /><span className="muted">vs {playerName(stake.playerB)}</span></td>
                    <td>{formatCoins(stake.stake)} Xu</td>
                    <td><span className="admin-status">{stake.status}</span></td>
                    <td>{stake.winnerId ? ` Thắng: ${stake.winnerId === stake.playerA.id ? playerName(stake.playerA) : playerName(stake.playerB)} · nhận ${formatCoins(stake.payout ?? 0)}` : stake.status === 'SETTLED' ? '—' : '—'}<br /><span className="muted">Phí quỹ: {formatCoins(stake.rakeAmount)}</span></td>
                    <td>{(stake.status === 'PENDING' || stake.status === 'HELD') && (
                      <Button variant="secondary" busy={busyId === stake.id} onClick={() => { setRefundTarget(stake); setRefundReason('') }}>Hoàn cược</Button>
                    )}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} total={stakes.data.total} onChange={setPage} />
            </>
          )}
        </section>
      )}

      {tab === 'ledger' && (
        <section className="surface admin-table-panel">
          <div className="admin-section-heading padded">
            <h2>Sổ quỹ hệ thống</h2>
            <Button variant="secondary" onClick={() => void exportCsv()}><Download size={15} />Xuất CSV</Button>
          </div>
          {ledger.isLoading ? <Loading /> : ledger.error ? <ErrorState message={ledger.error.message} retry={() => void ledger.refetch()} /> : !ledger.data?.items.length ? <EmptyState title="Quỹ chưa có biến động" description="Phí cược từ các trận đã thanh toán sẽ hiện tại đây." /> : (
            <>
              <div className="admin-table-scroll"><table className="admin-table">
                <thead><tr><th>Thời gian</th><th>Loại</th><th>Số Xu</th><th>Số dư quỹ</th><th>Nội dung</th></tr></thead>
                <tbody>{ledger.data.items.map(entry => (
                  <tr key={entry.id}>
                    <td className="muted">{dateTime(entry.createdAt)}</td>
                    <td>{entry.kind === 'RAKE_INCOME' ? 'Phí cược thu vào' : 'Tặng từ quỹ'}</td>
                    <td>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)}</td>
                    <td>{formatCoins(entry.balanceAfter)}</td>
                    <td>{entry.reason}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} total={ledger.data.total} onChange={setPage} />
            </>
          )}
          <div className="admin-section-heading padded"><h2>Tặng Xu từ quỹ hệ thống</h2></div>
          <form className="admin-form" onSubmit={submitGrant}>
            <Field id="xu-grant-account" label="ID tài khoản người nhận">
              <Input id="xu-grant-account" name="accountId" required />
            </Field>
            <Field id="xu-grant-amount" label="Số Xu">
              <Input id="xu-grant-amount" name="amount" type="number" min={1} max={100000000} step={1} required defaultValue={1000} />
            </Field>
            <Field id="xu-grant-reason" label="Lý do">
              <Input id="xu-grant-reason" name="reason" required minLength={3} maxLength={300} />
            </Field>
            {action.error && <p role="alert" className="field-error">{action.error}</p>}
            <Button busy={action.busy}><Coins size={15} />Tặng từ quỹ</Button>
          </form>
        </section>
      )}

      {tab === 'farm' && (
        <section className="surface admin-table-panel">
          <div className="admin-section-heading padded"><h2>Cặp người chơi chuyển Xu nhiều nhất</h2></div>
          <p className="admin-info">Một người liên tục thua cố ý cho cùng một người khác sẽ lộ ở đây (tổng tiền cược đã chuyển từ người thua sang người thắng).</p>
          {farm.isLoading ? <Loading /> : farm.error ? <ErrorState message={farm.error.message} retry={() => void farm.refetch()} /> : !farm.data?.pairs.length ? <EmptyState title="Chưa có trận cược nào đã thanh toán" /> : (
            <div className="admin-table-scroll"><table className="admin-table">
              <thead><tr><th>Người thua → Người thắng</th><th>Số trận</th><th>Tổng đã chuyển</th></tr></thead>
              <tbody>{farm.data.pairs.map(pair => (
                <tr key={`${pair.loserId}>${pair.winnerId}`}>
                  <td>{pair.loser ? playerName(pair.loser) : pair.loserId}<br /><span className="muted">→ {pair.winner ? playerName(pair.winner) : pair.winnerId}</span></td>
                  <td>{pair.count}</td>
                  <td>{formatCoins(pair.transferred)} Xu</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      )}

      {tab === 'config' && <XuConfigForm config={config} refresh={refresh} action={action} />}

      <Modal open={Boolean(refundTarget)} onClose={() => !busyId && setRefundTarget(null)} title="Hoàn cược khẩn cấp" description={refundTarget ? `Hoàn ${formatCoins(refundTarget.stake)} Xu cho cả hai người chơi của lượt ${refundTarget.roomCode}.` : ''}>
        <form className="admin-form" onSubmit={event => { event.preventDefault(); void refund() }}>
          <Field id="xu-refund-reason" label="Lý do hoàn cược">
            <Input id="xu-refund-reason" value={refundReason} onChange={event => setRefundReason(event.target.value)} required minLength={3} maxLength={300} />
          </Field>
          <div className="modal-actions">
            <Button variant="secondary" type="button" disabled={Boolean(busyId)} onClick={() => setRefundTarget(null)}>Để sau</Button>
            <Button busy={Boolean(busyId)} disabled={refundReason.trim().length < 3}>Hoàn cược</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

function XuConfigForm({ config, refresh, action }: {
  config: ReturnType<typeof useApiQuery<XuConfig>>
  refresh: () => Promise<unknown>
  action: ReturnType<typeof useAction>
}) {
  const [form, setForm] = useState<XuConfig | null>(null)
  useEffect(() => { if (config.data && !form) setForm(config.data) }, [config.data, form])
  if (config.isLoading) return <Loading label="Đang tải cấu hình Xu…" />
  if (config.error) return <ErrorState message={config.error.message} retry={() => void config.refetch()} />
  if (!form) return null
  const set = (patch: Partial<XuConfig>) => setForm({ ...form, ...patch })
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void action.run(async () => {
      const presets = form.presets
      await platformApi<XuConfig>('/admin/xu/config', { ...form, presets }, 'PUT')
      setForm(null)
      await refresh()
      toast('Đã lưu cấu hình Xu. Áp dụng cho giao dịch mới.')
    })
  }
  return (
    <section className="surface admin-table-panel">
      <div className="admin-section-heading padded"><h2>Cấu hình hệ thống Xu</h2></div>
      <form className="admin-form" onSubmit={submit}>
        <Field id="xu-cfg-rate" label="Tỉ lệ đổi (1 Vàng = X Xu)"><Input id="xu-cfg-rate" type="number" min={1} max={100000} step={1} value={form.xuPerVang} onChange={e => set({ xuPerVang: Number(e.target.value) })} required /></Field>
        <Field id="xu-cfg-rake" label="Phí hệ thống (% của pot, nhập 5 = 5%)"><Input id="xu-cfg-rake" type="number" min={0} max={20} step={0.1} value={form.rakeBps / 100} onChange={e => set({ rakeBps: Math.round(Number(e.target.value) * 100) })} required /></Field>
        <Field id="xu-cfg-min" label="Mức cược tối thiểu (Xu)"><Input id="xu-cfg-min" type="number" min={1} max={1000000} step={1} value={form.minStake} onChange={e => set({ minStake: Number(e.target.value) })} required /></Field>
        <Field id="xu-cfg-max" label="Mức cược tối đa (Xu)"><Input id="xu-cfg-max" type="number" min={1} max={10000000} step={1} value={form.maxStake} onChange={e => set({ maxStake: Number(e.target.value) })} required /></Field>
        <Field id="xu-cfg-presets" label="Mức gợi ý (cách nhau dấu phẩy)"><Input id="xu-cfg-presets" value={form.presets.join(', ')} onChange={e => set({ presets: e.target.value.split(',').map(v => Number(v.trim())).filter(v => Number.isInteger(v) && v > 0) })} /></Field>
        <Field id="xu-cfg-newbie" label="Quà tân thủ (Xu)"><Input id="xu-cfg-newbie" type="number" min={0} max={10000000} step={1} value={form.newbieGrant} onChange={e => set({ newbieGrant: Number(e.target.value) })} required /></Field>
        <Field id="xu-cfg-daily" label="Điểm danh mỗi ngày (Xu)"><Input id="xu-cfg-daily" type="number" min={0} max={10000000} step={1} value={form.dailyGrant} onChange={e => set({ dailyGrant: Number(e.target.value) })} required /></Field>
        <label className="check-label"><input type="checkbox" checked={form.exchangeEnabled} onChange={e => set({ exchangeEnabled: e.target.checked })} /> Cho đổi Vàng sang Xu</label>
        <label className="check-label"><input type="checkbox" checked={form.dailyEnabled} onChange={e => set({ dailyEnabled: e.target.checked })} /> Cho điểm danh nhận Xu</label>
        <p className="admin-info">Đang áp dụng: 1 Vàng = {formatCompactCoins(form.xuPerVang)} Xu · cược {formatCompactCoins(form.minStake)}–{formatCompactCoins(form.maxStake)} Xu · phí {form.rakeBps / 100}% vào quỹ hệ thống.</p>
        {action.error && <p role="alert" className="field-error">{action.error}</p>}
        <Button busy={action.busy}>Lưu cấu hình</Button>
      </form>
    </section>
  )
}
