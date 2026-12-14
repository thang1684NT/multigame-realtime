import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import {
  ArrowRightLeft, CheckCircle2, Coins, ExternalLink, Gift, History, LayoutDashboard,
  PlusCircle, QrCode, RefreshCw, Sparkles, XCircle
} from 'lucide-react'
import type {
  TopupOrderView, TopupPackage, WalletEntry, XuLedger, XuWalletView
} from '@multigame/contracts/cosmetics'
import { platformApi } from '../../services/api'
import { useAppStore } from '../../stores/app.store'
import { queryClient } from '../../lib/query-client'
import { toast } from '../../stores/feedback.store'
import { Button } from '../../components/ui/Button'
import { Loading, ErrorState, EmptyState } from '../../components/feedback/Feedback'
import { formatCoins } from '../cosmetics/constants'
import { useInventory } from '../cosmetics/hooks/useCosmetics'
import { useXuLedger, useXuWallet, xuInvalidationKeys } from '../xu/hooks'

type XuExchangeResult = { exchangedVang: number; creditedXu: number; balance: number; xuBalance: number; replayed: boolean }
type XuDailyResult = { alreadyClaimed: boolean; credited: number; xuBalance: number }
type WalletLedger = { items: WalletEntry[]; total: number; page: number; pageSize: number; pageCount: number }
type TopupList = { items: TopupOrderView[]; total: number; page: number; pageSize: number }
type WalletTab = 'overview' | 'topup' | 'xu' | 'history'
type HistoryKind = 'vang' | 'xu' | 'topup'

const TABS: Array<{ key: WalletTab; label: string; icon: typeof Coins }> = [
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'topup', label: 'Nạp Vàng', icon: PlusCircle },
  { key: 'xu', label: 'Xu cược', icon: Coins },
  { key: 'history', label: 'Lịch sử', icon: History }
]
const KIND_LABELS: Record<HistoryKind, string> = { vang: 'Vàng', xu: 'Xu', topup: 'Nạp' }
const STATUS_LABELS: Record<string, string> = {
  CREATING: 'Đang tạo đơn', PENDING: 'Chờ thanh toán', PAID: 'Đã thanh toán và cộng Vàng',
  CANCELLED: 'Đã hủy', EXPIRED: 'Đã hết hạn', FAILED: 'Thất bại', REVIEW_REQUIRED: 'Cần kiểm tra giao dịch'
}
const formatVnd = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + 'đ'

type HistoryRow = {
  id: string
  kind: HistoryKind
  title: string
  detail: string
  amount: number
  unit: string
  at: string
  order?: TopupOrderView
}

function buildHistoryRows(
  vang: WalletEntry[] | undefined,
  xu: WalletEntry[] | undefined,
  orders: TopupOrderView[] | undefined
): HistoryRow[] {
  const rows: HistoryRow[] = []
  vang?.forEach(entry => rows.push({
    id: `vang-${entry.id}`, kind: 'vang', title: entry.reason,
    detail: new Date(entry.createdAt).toLocaleString('vi-VN'),
    amount: entry.amount, unit: 'Vàng', at: entry.createdAt
  }))
  xu?.forEach(entry => rows.push({
    id: `xu-${entry.id}`, kind: 'xu', title: entry.reason,
    detail: new Date(entry.createdAt).toLocaleString('vi-VN'),
    amount: entry.amount, unit: 'Xu', at: entry.createdAt
  }))
  orders?.forEach(order => rows.push({
    id: `topup-${order.id}`, kind: 'topup', title: `Nạp ${formatCoins(order.coins)} Vàng`,
    detail: `${formatVnd(order.amountVnd)} · ${STATUS_LABELS[order.status] ?? order.status}`,
    amount: order.coins, unit: 'Vàng', at: order.createdAt, order
  }))
  return rows.sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime())
}

function HistoryList(props: {
  rows: HistoryRow[]
  onSelectOrder: (order: TopupOrderView) => void
  emptyTitle: string
  emptyDescription?: string
}) {
  if (!props.rows.length) {
    return <EmptyState title={props.emptyTitle} description={props.emptyDescription} />
  }
  return <ul className="wallet-list wallet-history-list">
    {props.rows.map(row => {
      const body = <>
        <span className="wallet-history-main">
          <span className="wallet-history-top">
            <span className={`wallet-history-kind is-${row.kind}`}>{KIND_LABELS[row.kind]}</span>
            <strong>{row.title}</strong>
          </span>
          <small>{row.detail}</small>
        </span>
        <em className={row.amount >= 0 ? 'positive' : ''}>
          {row.amount > 0 ? '+' : ''}{formatCoins(row.amount)} {row.unit}
        </em>
      </>
      return <li key={row.id}>
        {row.order
          ? <button type="button" onClick={() => props.onSelectOrder(row.order!)}>{body}</button>
          : <div className="wallet-history-row">{body}</div>}
      </li>
    })}
  </ul>
}

function TopupOrderCard(props: {
  order: TopupOrderView
  busy: string
  returnTo: string | null
  onAct: (kind: 'cancel' | 'simulate' | 'refresh') => void
}) {
  const { order } = props
  const isMock = order.checkoutUrl?.includes('mockPay=1') ?? false
  const pending = order.status === 'PENDING' || order.status === 'CREATING'
  return <section className="surface topup-status" aria-live="polite">
    <header><div><h2>{STATUS_LABELS[order.status] ?? order.status}</h2><p>Mã đơn {order.orderCode} · {formatVnd(order.amountVnd)} → {formatCoins(order.coins)} Vàng{order.expiresAt ? ` · Hạn ${new Date(order.expiresAt).toLocaleString('vi-VN')}` : ''}</p></div>
      <span className={`topup-status-badge status-${order.status.toLowerCase()}`}>{order.status}</span></header>
    {pending && <div className="topup-actions">
      {order.qrCode && (order.qrCode.startsWith('data:') || order.qrCode.startsWith('http')) && <img className="topup-qr" src={order.qrCode} alt="Mã QR thanh toán PayOS" />}
      {!order.qrCode && <QrCode size={48} aria-hidden />}
      {order.checkoutUrl && <a className="btn primary" href={order.checkoutUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />Mở trang thanh toán PayOS</a>}
      <Button variant="secondary" busy={props.busy === 'refresh'} onClick={() => props.onAct('refresh')}><RefreshCw size={15} />Kiểm tra trạng thái</Button>
      <Button variant="ghost" busy={props.busy === 'cancel'} onClick={() => props.onAct('cancel')}><XCircle size={15} />Hủy đơn</Button>
      {isMock && <Button variant="secondary" busy={props.busy === 'simulate'} onClick={() => props.onAct('simulate')}>Mô phỏng thanh toán hoàn tất</Button>}
    </div>}
    {order.status === 'PAID' && <p className="topup-done">Vàng đã được cộng vào ví.{props.returnTo ? <> <Link to={props.returnTo}>Quay lại bộ đang xem</Link></> : <> <Link to="/shop">Tới cửa hàng</Link></>}</p>}
    {order.status === 'REVIEW_REQUIRED' && <p className="field-error" role="alert">Giao dịch cần được kiểm tra; vui lòng giữ mã đơn và liên hệ quản trị nếu đã chuyển tiền.</p>}
  </section>
}

function XuPanel(props: {
  wallet: UseQueryResult<XuWalletView>
  ledger: UseQueryResult<XuLedger>
  amountVang: string
  onAmountChange: (value: string) => void
  busy: string
  error: string
  onExchange: () => void
  onClaimDaily: () => void
  claimedToday: boolean
  vangBalance: number
}) {
  const { wallet, ledger } = props
  const perVang = wallet.data?.xuPerVang ?? 1000
  const amount = Math.floor(Number(props.amountVang) || 0)
  const preview = amount > 0 ? amount * perVang : 0
  const locked = wallet.data?.held ?? 0
  return <div className="wallet-xu-layout">
    <section className="surface wallet-xu-hero" aria-labelledby="xu-wallet-heading">
      <div className="wallet-xu-hero-copy">
        <span className="eyebrow">XU CHƠI THƯỜNG</span>
        <h2 id="xu-wallet-heading">Ví Xu chơi thường</h2>
        <p>Dùng để vào bàn thường Caro, Cờ vua và Cờ tướng. Phòng xếp hạng miễn phí.</p>
      </div>
      {wallet.isLoading ? <Loading label="Đang tải ví Xu…" /> : wallet.error ? <ErrorState message={wallet.error.message} retry={() => void wallet.refetch()} /> :
        <div className="wallet-xu-stats">
          <div className="wallet-xu-stat">
            <small>Khả dụng</small>
            <strong data-testid="xu-balance">{formatCoins(wallet.data?.balance ?? 0)}</strong>
            <span>Xu</span>
          </div>
          <div className={`wallet-xu-stat ${locked > 0 ? 'is-held' : ''}`}>
            <small>Đang khóa</small>
            <strong>{formatCoins(locked)}</strong>
            <span>Xu trong bàn</span>
          </div>
        </div>}
    </section>
    {props.error && <p className="field-error" role="alert">{props.error}</p>}
    <div className="wallet-xu-grid">
      <section className="surface wallet-exchange-card" aria-labelledby="xu-exchange-heading">
        <header className="wallet-card-heading">
          <div className="wallet-card-title">
            <span className="wallet-card-icon"><ArrowRightLeft size={18} /></span>
            <div><h3 id="xu-exchange-heading">Đổi Vàng sang Xu</h3><p>Quy đổi một chiều, dùng Xu để vào bàn chơi thường.</p></div>
          </div>
          <span className="wallet-rate-chip">1 Vàng = {formatCoins(perVang)} Xu</span>
        </header>
        <form className="wallet-exchange-form" onSubmit={event => { event.preventDefault(); props.onExchange() }}>
          <div className="wallet-exchange-field">
            <label htmlFor="xu-exchange-amount">Bạn đổi</label>
            <div className="wallet-amount-input">
              <input id="xu-exchange-amount" type="number" min={1} step={1} value={props.amountVang} onChange={event => props.onAmountChange(event.target.value)} placeholder="0" />
              <span>Vàng</span>
            </div>
            <small>Ví Vàng hiện có: {formatCoins(props.vangBalance)} Vàng</small>
          </div>
          <span className="wallet-exchange-arrow" aria-hidden="true"><ArrowRightLeft size={18} /></span>
          <div className="wallet-exchange-field">
            <span className="wallet-field-label">Bạn nhận</span>
            <div className={`wallet-amount-preview ${preview > 0 ? 'is-active' : ''}`} aria-live="polite">
              <strong>{formatCoins(preview)}</strong><span>Xu</span>
            </div>
            <small>{preview > 0 ? `Quy đổi từ ${formatCoins(amount)} Vàng` : 'Nhập số Vàng để xem quy đổi'}</small>
          </div>
          <Button type="submit" variant="primary" busy={props.busy === 'exchange'} disabled={props.busy !== '' || !props.amountVang}>
            <ArrowRightLeft size={16} />Đổi sang Xu
          </Button>
        </form>
      </section>
      <section className={`surface wallet-daily-panel ${props.claimedToday ? 'is-claimed' : ''}`}>
        <span className="wallet-daily-orbit">{props.claimedToday ? <CheckCircle2 size={22} /> : <Gift size={22} />}</span>
        <span className="wallet-daily-kicker">QUÀ MỖI NGÀY</span>
        <h3>{props.claimedToday ? 'Đã điểm danh hôm nay' : 'Nhận Xu miễn phí mỗi ngày'}</h3>
        <p>{props.claimedToday ? `Bạn đã nhận ${formatCoins(wallet.data?.dailyGrant ?? 1000)} Xu hôm nay. Mai quay lại nhận tiếp nhé.` : `Điểm danh một lần mỗi ngày để nhận ${formatCoins(wallet.data?.dailyGrant ?? 1000)} Xu.`}</p>
        <Button busy={props.busy === 'daily'} onClick={props.onClaimDaily} disabled={props.busy !== '' || props.claimedToday}>
          {props.claimedToday ? <><CheckCircle2 size={16} />Đã nhận</> : <><Gift size={16} />Điểm danh</>}
        </Button>
        <small className="wallet-daily-note">Làm mới vào 0 giờ mỗi ngày (giờ Việt Nam).</small>
      </section>
    </div>
    <section className="surface wallet-ledger-card" aria-labelledby="xu-ledger-heading">
      <header className="wallet-card-heading"><div><h2 id="xu-ledger-heading">Biến động Xu</h2><p>Thưởng, cược và hoàn cược gần đây.</p></div></header>
      {ledger.isLoading ? <Loading /> : ledger.error ? <ErrorState message={ledger.error.message} retry={() => void ledger.refetch() } /> : ledger.data?.items.length
        ? <ul className="wallet-list">{ledger.data.items.map(entry => <li key={entry.id}><div className="wallet-history-row"><span><strong>{entry.reason}</strong><small>{new Date(entry.createdAt).toLocaleString('vi-VN')}</small></span><em className={entry.amount >= 0 ? 'positive' : ''}>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)} Xu</em></div></li>)}</ul>
        : <EmptyState title="Chưa có giao dịch Xu" description="Điểm danh hoặc thắng trận để nhận Xu." />}
    </section>
  </div>
}

export default function WalletPage() {
  const account = useAppStore(state => state.account)
  const [params, setParams] = useSearchParams()
  const returnTo = params.get('returnTo')
  const orderId = params.get('orderId')
  const requestedTab = params.get('tab')
  const activeTab: WalletTab = TABS.some(tab => tab.key === requestedTab)
    ? requestedTab as WalletTab
    : (returnTo || orderId ? 'topup' : 'overview')
  const selectTab = (tab: WalletTab) => {
    const next = new URLSearchParams(params)
    next.set('tab', tab)
    setParams(next, { replace: true })
  }
  const inventory = useInventory()
  const balance = inventory.data?.balance ?? 0
  const xuWallet = useXuWallet()
  const [historySize, setHistorySize] = useState(20)
  const xuLedger = useXuLedger(historySize)
  const packages = useQuery({
    queryKey: ['topup-packages'],
    queryFn: ({ signal }) => platformApi<{ packages: TopupPackage[]; enabled: boolean }>('/payments/packages', undefined, 'GET', signal)
  })
  const orders = useQuery({
    queryKey: ['my-topups', account?.id, historySize],
    enabled: Boolean(account && !account.isGuest),
    queryFn: ({ signal }) => platformApi<TopupList>(`/payments/topups?pageSize=${historySize}`, undefined, 'GET', signal)
  })
  const ledger = useQuery({
    queryKey: ['my-wallet-ledger', account?.id, historySize],
    enabled: Boolean(account && !account.isGuest),
    queryFn: ({ signal }) => platformApi<WalletLedger>(`/cosmetics/wallet?pageSize=${historySize}`, undefined, 'GET', signal)
  })
  const [activeOrder, setActiveOrder] = useState<TopupOrderView | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [amountVang, setAmountVang] = useState('')
  const [claimedToday, setClaimedToday] = useState(false)
  const [historyFilter, setHistoryFilter] = useState<'all' | HistoryKind>('all')
  const dailyClaimed = claimedToday || (xuWallet.data?.dailyClaimedToday ?? false)
  const requestIds = useRef(new Map<string, string>())
  const requestIdFor = (packageId: string) => {
    const existing = requestIds.current.get(packageId)
    if (existing) return existing
    const created = crypto.randomUUID()
    requestIds.current.set(packageId, created)
    return created
  }

  const historyRows = useMemo(
    () => buildHistoryRows(ledger.data?.items, xuLedger.data?.items, orders.data?.items),
    [ledger.data, xuLedger.data, orders.data]
  )
  const filteredRows = historyFilter === 'all' ? historyRows : historyRows.filter(row => row.kind === historyFilter)
  const pendingOrder = activeOrder && ['PENDING', 'CREATING'].includes(activeOrder.status)
    ? activeOrder
    : orders.data?.items.find(order => order.status === 'PENDING' || order.status === 'CREATING')
  const historyHasMore = historySize < 100 && (
    (ledger.data?.total ?? 0) > (ledger.data?.items.length ?? 0)
    || (xuLedger.data?.total ?? 0) > (xuLedger.data?.items.length ?? 0)
    || (orders.data?.total ?? 0) > (orders.data?.items.length ?? 0)
  )
  const invalidateWallets = () => Promise.all(
    Array.from(new Set([...xuInvalidationKeys(), 'my-topups'])).map(key => queryClient.invalidateQueries({ queryKey: [key] }))
  )
  const exchange = async () => {
    const amount = Number(amountVang)
    if (!Number.isInteger(amount) || amount < 1) { setError('Nhập số Vàng nguyên từ 1 trở lên.'); return }
    setBusy('exchange'); setError('')
    try {
      const result = await platformApi<XuExchangeResult>('/xu/exchange', { amountVang: amount, requestId: crypto.randomUUID() })
      setAmountVang('')
      await invalidateWallets()
      toast(`Đã đổi ${formatCoins(result.exchangedVang)} Vàng thành ${formatCoins(result.creditedXu)} Xu.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không đổi được Vàng sang Xu.')
    } finally { setBusy('') }
  }
  const claimDaily = async () => {
    setBusy('daily'); setError('')
    try {
      const result = await platformApi<XuDailyResult>('/xu/daily-claim', {})
      setClaimedToday(true)
      await invalidateWallets()
      toast(result.alreadyClaimed ? 'Hôm nay bạn đã điểm danh rồi.' : `Đã điểm danh: +${formatCoins(result.credited)} Xu.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không điểm danh được.')
    } finally { setBusy('') }
  }

  // Resume a pending order after reload/return from PayOS and poll until settled.
  useEffect(() => {
    if (!orderId || !account || account.isGuest) return
    let cancelled = false
    platformApi<TopupOrderView>(`/payments/topups/${orderId}`).then(order => { if (!cancelled) setActiveOrder(order) }).catch(() => undefined)
    return () => { cancelled = true }
  }, [account, orderId])

  useEffect(() => {
    if (!activeOrder || (activeOrder.status !== 'PENDING' && activeOrder.status !== 'CREATING')) return
    const timer = setInterval(async () => {
      try {
        const fresh = await platformApi<TopupOrderView>(`/payments/topups/${activeOrder.id}`)
        setActiveOrder(fresh)
        if (fresh.status === 'PAID') {
          clearInterval(timer)
          await invalidateWallets()
          toast(`Đã cộng ${formatCoins(fresh.coins)} Vàng vào ví.`)
        }
      } catch { /* keep polling; next tick retries */ }
    }, 3000)
    return () => clearInterval(timer)
  }, [activeOrder?.id, activeOrder?.status])

  const createTopup = async (pkg: TopupPackage) => {
    setBusy(pkg.id); setError('')
    try {
      const order = await platformApi<TopupOrderView>('/payments/topups', { packageId: pkg.id, requestId: requestIdFor(pkg.id) })
      setActiveOrder(order)
      selectTab('topup')
      await queryClient.invalidateQueries({ queryKey: ['my-topups'] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không tạo được đơn nạp.')
    } finally { setBusy('') }
  }
  const act = async (kind: 'cancel' | 'simulate' | 'refresh') => {
    if (!activeOrder) return
    setBusy(kind); setError('')
    try {
      const order = kind === 'refresh'
        ? await platformApi<TopupOrderView>(`/payments/topups/${activeOrder.id}`)
        : kind === 'cancel'
          ? await platformApi<TopupOrderView>(`/payments/topups/${activeOrder.id}/cancel`, {})
          : (await platformApi<{ order: TopupOrderView }>(`/payments/topups/${activeOrder.id}/simulate`, {})).order
      setActiveOrder(order)
      await invalidateWallets()
      if (order.status === 'PAID') toast(`Đã cộng ${formatCoins(order.coins)} Vàng vào ví.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không cập nhật được đơn nạp.')
    } finally { setBusy('') }
  }
  const selectOrder = (order: TopupOrderView) => {
    setActiveOrder(order)
    selectTab('topup')
  }

  if (!account || account.isGuest) {
    return <section className="wallet-page"><div className="surface wallet-signin"><Coins size={36} /><h1>Ví của tôi</h1><p>Đăng nhập để nạp Vàng, nhận Xu và mua bộ skin.</p><Link className="btn primary" to="/login?next=%2Fwallet">Đăng nhập</Link></div></section>
  }

  const heldXu = xuWallet.data?.held ?? 0
  return <section className="wallet-page">
    <header className="wallet-hero">
      <div className="wallet-hero-copy">
        <span className="eyebrow">VÍ DÙNG CHUNG</span>
        <h1>Ví của tôi</h1>
        <p>Vàng để mua skin, Xu để vào bàn chơi thường. Đổi Vàng sang Xu bất cứ lúc nào — 1 Vàng = 1.000 Xu.</p>
      </div>
      <div className="wallet-hero-balances">
        <article className="wallet-balance-card is-vang" aria-label={`Số dư ${balance} Vàng`}>
          <span className="wallet-balance-icon"><Coins size={20} /></span>
          <div><small>Vàng</small><strong data-testid="wallet-balance">{formatCoins(balance)}</strong><em>Mua skin</em></div>
        </article>
        <article className="wallet-balance-card is-xu" aria-label={`Số dư ${xuWallet.data?.balance ?? 0} Xu`}>
          <span className="wallet-balance-icon"><Sparkles size={20} /></span>
          <div><small>Xu</small><strong>{formatCoins(xuWallet.data?.balance ?? 0)}</strong><em>{heldXu > 0 ? `Đang khóa ${formatCoins(heldXu)}` : 'Chơi thường'}</em></div>
        </article>
      </div>
    </header>

    <div className="segmented-tabs wallet-tabs" role="tablist" aria-label="Ví của tôi">
      {TABS.map(({ key, label, icon: Icon }) => <button
        key={key}
        type="button"
        role="tab"
        id={`wallet-tab-${key}`}
        aria-selected={activeTab === key}
        aria-controls={`wallet-panel-${key}`}
        className={activeTab === key ? 'active' : ''}
        onClick={() => selectTab(key)}
      ><Icon size={15} />{label}</button>)}
    </div>

    <div className="wallet-tab-panel" role="tabpanel" id={`wallet-panel-${activeTab}`} aria-labelledby={`wallet-tab-${activeTab}`}>
      {error && <p className="field-error" role="alert">{error}</p>}

      {activeTab === 'overview' && <>
        {pendingOrder && <button type="button" className="wallet-pending-banner" onClick={() => selectOrder(pendingOrder)}>
          <span className="wallet-card-icon"><CheckCircle2 size={18} /></span>
          <span><strong>Đơn nạp đang chờ thanh toán</strong><small>{formatVnd(pendingOrder.amountVnd)} → {formatCoins(pendingOrder.coins)} Vàng · {pendingOrder.orderCode}</small></span>
          <em>Xem đơn</em>
        </button>}
        <div className="wallet-action-grid">
          <article className="surface wallet-action-card">
            <span className="wallet-card-icon"><PlusCircle size={19} /></span>
            <h2>Nạp Vàng</h2>
            <p>Nạp VND qua PayOS để mua bộ skin cho mọi game.</p>
            <Button variant="secondary" onClick={() => selectTab('topup')}>Xem gói nạp</Button>
          </article>
          <article className="surface wallet-action-card">
            <span className="wallet-card-icon"><ArrowRightLeft size={19} /></span>
            <h2>Đổi Vàng → Xu</h2>
            <p>1 Vàng = 1.000 Xu. Xu dùng để vào bàn chơi thường.</p>
            <Button variant="secondary" onClick={() => selectTab('xu')}>Đổi sang Xu</Button>
          </article>
          <article className={`surface wallet-action-card ${dailyClaimed ? 'is-claimed' : ''}`}>
            <span className="wallet-card-icon">{dailyClaimed ? <CheckCircle2 size={19} /> : <Gift size={19} />}</span>
            <h2>{dailyClaimed ? 'Đã nhận quà hôm nay' : 'Quà mỗi ngày'}</h2>
            <p>{dailyClaimed ? `Bạn đã điểm danh và nhận ${formatCoins(xuWallet.data?.dailyGrant ?? 1000)} Xu. Mai quay lại nhận tiếp.` : `Điểm danh nhận ${formatCoins(xuWallet.data?.dailyGrant ?? 1000)} Xu, mỗi ngày một lần.`}</p>
            <Button busy={busy === 'daily'} disabled={busy !== '' || dailyClaimed} onClick={() => void claimDaily()}>{dailyClaimed ? <><CheckCircle2 size={15} />Đã nhận</> : 'Điểm danh ngay'}</Button>
          </article>
        </div>
        {packages.data?.enabled && <section className="surface wallet-quick-topup" aria-label="Nạp nhanh">
          <div><span className="wallet-card-icon"><Coins size={18} /></span><strong>Nạp nhanh</strong></div>
          <div className="wallet-quick-topup-actions">
            {packages.data.packages.slice(0, 4).map(pkg => <Button key={pkg.id} variant="secondary" busy={busy === pkg.id} disabled={Boolean(pendingOrder)} onClick={() => void createTopup(pkg)}>Nạp {formatCoins(pkg.coins)} Vàng</Button>)}
          </div>
        </section>}
        <section className="surface wallet-recent" aria-labelledby="wallet-recent-heading">
          <header className="wallet-card-heading">
            <div><h2 id="wallet-recent-heading">Hoạt động gần đây</h2><p>Vàng, Xu và đơn nạp mới nhất của bạn.</p></div>
            <button type="button" className="wallet-text-link" onClick={() => selectTab('history')}>Xem tất cả</button>
          </header>
          {ledger.isLoading || xuLedger.isLoading || orders.isLoading
            ? <Loading />
            : <HistoryList rows={historyRows.slice(0, 6)} onSelectOrder={selectOrder} emptyTitle="Chưa có hoạt động" emptyDescription="Nạp Vàng, đổi Xu hoặc chơi một ván để bắt đầu." />}
        </section>
      </>}

      {activeTab === 'topup' && <>
        {packages.isLoading ? <Loading label="Đang tải gói nạp…" /> : packages.error ? <ErrorState message={packages.error.message} retry={() => void packages.refetch()} /> : <>
          {!packages.data?.enabled && <p className="field-error" role="alert">Nạp Vàng qua PayOS tạm ngừng; các đơn đã tạo vẫn được xử lý.</p>}
          <div className="topup-packages" role="group" aria-label="Chọn gói nạp">
            {(packages.data?.packages ?? []).map(pkg => <article key={pkg.id} className="topup-package surface">
              <strong>{formatVnd(pkg.amountVnd)}</strong><span><Coins size={15} />{formatCoins(pkg.coins)} Vàng</span>
              <Button busy={busy === pkg.id} disabled={!packages.data?.enabled || Boolean(pendingOrder)} onClick={() => void createTopup(pkg)}>Nạp {formatCoins(pkg.coins)} Vàng</Button>
            </article>)}
          </div>
        </>}
        {activeOrder && <TopupOrderCard order={activeOrder} busy={busy} returnTo={returnTo} onAct={act} />}
        <section className="surface wallet-list-card" aria-labelledby="topup-history-heading">
          <header className="wallet-card-heading"><div><h2 id="topup-history-heading">Đơn nạp</h2><p>Bấm một đơn để xem mã QR và trạng thái.</p></div></header>
          {orders.isLoading ? <Loading /> : orders.error ? <ErrorState message={orders.error.message} retry={() => void orders.refetch()} /> : orders.data?.items.length
            ? <ul className="wallet-list">{orders.data.items.map(order => <li key={order.id}><button type="button" onClick={() => setActiveOrder(order)}><span><strong>{formatVnd(order.amountVnd)} → {formatCoins(order.coins)} Vàng</strong><small>{new Date(order.createdAt).toLocaleString('vi-VN')} · {order.orderCode}</small></span><em>{STATUS_LABELS[order.status] ?? order.status}</em></button></li>)}</ul>
            : <EmptyState title="Chưa có đơn nạp" description="Chọn một gói nạp phía trên để bắt đầu." />}
        </section>
      </>}

      {activeTab === 'xu' && <XuPanel
        wallet={xuWallet}
        ledger={xuLedger}
        amountVang={amountVang}
        onAmountChange={setAmountVang}
        busy={busy}
        error={error}
        onExchange={() => void exchange()}
        onClaimDaily={() => void claimDaily()}
        claimedToday={dailyClaimed}
        vangBalance={balance}
      />}

      {activeTab === 'history' && <section className="surface wallet-history-card" aria-labelledby="wallet-history-heading">
        <header className="wallet-card-heading">
          <div><h2 id="wallet-history-heading">Lịch sử giao dịch</h2><p>Tất cả biến động Vàng, Xu và đơn nạp trong một chỗ.</p></div>
          <span className="wallet-history-count">{formatCoins(historyRows.length)} mục đang xem</span>
        </header>
        <div className="wallet-filters" role="group" aria-label="Lọc lịch sử">
          {([['all', 'Tất cả'], ['vang', 'Vàng'], ['xu', 'Xu'], ['topup', 'Đơn nạp']] as const).map(([key, label]) =>
            <button key={key} type="button" className={historyFilter === key ? 'active' : ''} aria-pressed={historyFilter === key} onClick={() => setHistoryFilter(key)}>{label}</button>)}
        </div>
        {ledger.isLoading || xuLedger.isLoading || orders.isLoading
          ? <Loading />
          : <HistoryList rows={filteredRows} onSelectOrder={selectOrder} emptyTitle="Chưa có giao dịch phù hợp" emptyDescription="Thử bộ lọc khác hoặc chơi một ván để có giao dịch mới." />}
        {historyHasMore && <div className="wallet-load-more">
          <Button variant="secondary" busy={ledger.isFetching || xuLedger.isFetching || orders.isFetching} onClick={() => setHistorySize(size => Math.min(100, size + 20))}>Tải thêm</Button>
        </div>}
      </section>}
    </div>
  </section>
}
