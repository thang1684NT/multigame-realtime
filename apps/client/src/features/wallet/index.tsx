import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import {
  ArrowRightLeft, CheckCircle2, Coins, ExternalLink, Gift, History, LayoutDashboard,
  PlusCircle, QrCode, RefreshCw, Sparkles, XCircle
} from 'lucide-react'
import type {
  TopupOrderView, TopupPackage, WalletEntry, XuWalletView
} from '@multigame/contracts/cosmetics'
import { platformApi } from '../../services/api'
import { useAppStore } from '../../stores/app.store'
import { toast } from '../../stores/feedback.store'
import { Button } from '../../components/ui/Button'
import { Loading, ErrorState, EmptyState } from '../../components/feedback/Feedback'
import { formatCoins } from '../cosmetics/constants'
import { useInventory } from '../cosmetics/hooks/useCosmetics'
import { useXuWallet, xuInvalidationKeys } from '../xu/hooks'
import { DailyMissions } from './DailyMissions'

type XuExchangeResult = { exchangedVang: number; creditedXu: number; balance: number; xuBalance: number; replayed: boolean }
type XuDailyResult = { alreadyClaimed: boolean; credited: number; xuBalance: number }
type WalletPageData<T> = { items: T[]; total: number; page: number; pageSize: number }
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
const isPendingOrder = (order: TopupOrderView) => order.status === 'PENDING' || order.status === 'CREATING'

function useWalletHistory<T extends { id: string }>(key: string, accountId: string, path: string) {
  return useInfiniteQuery({
    queryKey: [key, accountId, 'pages'],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => platformApi<WalletPageData<T>>(
      `${path}?pageSize=20${pageParam > 1 ? `&page=${pageParam}` : ''}`, undefined, 'GET', signal
    ),
    getNextPageParam: last => last.page * last.pageSize < last.total ? last.page + 1 : undefined,
    select: data => {
      // A new transaction can shift a row onto the next page between requests.
      const entries = new Map<string, T>()
      for (const page of data.pages) for (const item of page.items) entries.set(item.id, item)
      return Array.from(entries.values())
    }
  })
}

type HistoryQuery = ReturnType<typeof useWalletHistory<WalletEntry | TopupOrderView>>

function HistoryFeedback({ queries }: { queries: HistoryQuery[] }) {
  const failed = queries.filter(query => query.error)
  if (failed.length) return <ErrorState message={failed[0].error!.message} retry={() => {
    for (const query of failed) void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
  }} />
  return queries.some(query => query.isLoading) ? <Loading /> : null
}

function LoadMore({ queries }: { queries: HistoryQuery[] }) {
  const remaining = queries.filter(query => query.hasNextPage)
  if (!remaining.length || queries.some(query => query.error)) return null
  return <div className="wallet-load-more">
    <Button variant="secondary" busy={queries.some(query => query.isFetching)} onClick={() => {
      for (const query of remaining) void query.fetchNextPage()
    }}>Tải thêm</Button>
  </div>
}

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
        <em className={!row.order && row.amount >= 0 ? 'positive' : ''}>
          {!row.order && row.amount > 0 ? '+' : ''}{formatCoins(row.amount)} {row.unit}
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
  const pending = isPendingOrder(order)
  return <section className="surface topup-status" aria-live="polite">
    <header><div><h2>{STATUS_LABELS[order.status] ?? order.status}</h2><p>Mã đơn {order.orderCode} · {formatVnd(order.amountVnd)} → {formatCoins(order.coins)} Vàng{order.expiresAt ? ` · Hạn ${new Date(order.expiresAt).toLocaleString('vi-VN')}` : ''}</p></div>
      <span className={`topup-status-badge status-${order.status.toLowerCase()}`}>{order.status}</span></header>
    {pending && <div className="topup-actions">
      {order.qrCode && (order.qrCode.startsWith('data:') || order.qrCode.startsWith('http')) && <img className="topup-qr" src={order.qrCode} alt="Mã QR thanh toán PayOS" />}
      {!order.qrCode && <QrCode size={48} aria-hidden />}
      {order.checkoutUrl && <a className="btn primary" href={order.checkoutUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />Mở trang thanh toán PayOS</a>}
      <Button variant="secondary" disabled={Boolean(props.busy)} busy={props.busy === 'refresh'} onClick={() => props.onAct('refresh')}><RefreshCw size={15} />Kiểm tra trạng thái</Button>
      <Button variant="ghost" disabled={Boolean(props.busy)} busy={props.busy === 'cancel'} onClick={() => props.onAct('cancel')}><XCircle size={15} />Hủy đơn</Button>
      {isMock && <Button variant="secondary" disabled={Boolean(props.busy)} busy={props.busy === 'simulate'} onClick={() => props.onAct('simulate')}>Mô phỏng thanh toán hoàn tất</Button>}
    </div>}
    {order.status === 'PAID' && <p className="topup-done">Vàng đã được cộng vào ví.{props.returnTo ? <> <Link to={props.returnTo}>Quay lại bộ đang xem</Link></> : <> <Link to="/shop">Tới cửa hàng</Link></>}</p>}
    {order.status === 'REVIEW_REQUIRED' && <p className="field-error" role="alert">Giao dịch cần được kiểm tra; vui lòng giữ mã đơn và liên hệ quản trị nếu đã chuyển tiền.</p>}
  </section>
}

function XuPanel(props: {
  wallet: UseQueryResult<XuWalletView>
  ledger: ReturnType<typeof useWalletHistory<WalletEntry>>
  amountVang: string
  onAmountChange: (value: string) => void
  busy: string
  onExchange: () => void
  onClaimDaily: () => void
  vangBalance?: number
}) {
  const { wallet, ledger } = props
  const perVang = wallet.data?.xuPerVang
  const claimedToday = wallet.data?.dailyClaimedToday
  const amount = Math.floor(Number(props.amountVang) || 0)
  const preview = amount > 0 && perVang ? amount * perVang : 0
  const locked = wallet.data?.held ?? 0
  return <div className="wallet-xu-layout">
    <section className="surface wallet-xu-hero" aria-labelledby="xu-wallet-heading">
      <div className="wallet-xu-hero-copy">
        <span className="eyebrow">XU CHƠI THƯỜNG</span>
        <h2 id="xu-wallet-heading">Ví Xu chơi thường</h2>
        <p>Dùng để vào bàn thường Caro, Cờ vua và Cờ tướng. Phòng xếp hạng miễn phí.</p>
      </div>
      {wallet.data &&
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
    {wallet.data && <div className="wallet-xu-grid">
      <section className="surface wallet-exchange-card" aria-labelledby="xu-exchange-heading">
        <header className="wallet-card-heading">
          <div className="wallet-card-title">
            <span className="wallet-card-icon"><ArrowRightLeft size={18} /></span>
            <div><h3 id="xu-exchange-heading">Đổi Vàng sang Xu</h3><p>Quy đổi một chiều, dùng Xu để vào bàn chơi thường.</p></div>
          </div>
          <span className="wallet-rate-chip">1 Vàng = {formatCoins(wallet.data.xuPerVang)} Xu</span>
        </header>
        <form className="wallet-exchange-form" onSubmit={event => { event.preventDefault(); props.onExchange() }}>
          <div className="wallet-exchange-field">
            <label htmlFor="xu-exchange-amount">Bạn đổi</label>
            <div className="wallet-amount-input">
              <input id="xu-exchange-amount" type="number" min={1} max={100000} step={1} disabled={props.busy === 'exchange'} value={props.amountVang} onChange={event => props.onAmountChange(event.target.value)} placeholder="0" />
              <span>Vàng</span>
            </div>
            {props.vangBalance !== undefined && <small>Ví Vàng hiện có: {formatCoins(props.vangBalance)} Vàng</small>}
          </div>
          <span className="wallet-exchange-arrow" aria-hidden="true"><ArrowRightLeft size={18} /></span>
          <div className="wallet-exchange-field">
            <span className="wallet-field-label">Bạn nhận</span>
            <div className={`wallet-amount-preview ${preview > 0 ? 'is-active' : ''}`} aria-live="polite">
              <strong>{formatCoins(preview)}</strong><span>Xu</span>
            </div>
            <small>{preview > 0 ? `Quy đổi từ ${formatCoins(amount)} Vàng` : 'Nhập số Vàng để xem quy đổi'}</small>
          </div>
          <Button type="submit" variant="primary" busy={props.busy === 'exchange'} disabled={props.busy !== '' || !props.amountVang || !perVang || wallet.isError}>
            <ArrowRightLeft size={16} />Đổi sang Xu
          </Button>
        </form>
      </section>
      <section className={`surface wallet-daily-panel ${claimedToday ? 'is-claimed' : ''}`}>
        <span className="wallet-daily-orbit">{claimedToday ? <CheckCircle2 size={22} /> : <Gift size={22} />}</span>
        <span className="wallet-daily-kicker">QUÀ MỖI NGÀY</span>
        <h3>{claimedToday ? 'Đã điểm danh hôm nay' : 'Nhận Xu miễn phí mỗi ngày'}</h3>
        <p>{claimedToday ? `Bạn đã nhận ${formatCoins(wallet.data.dailyGrant)} Xu hôm nay. Mai quay lại nhận tiếp nhé.` : `Điểm danh một lần mỗi ngày để nhận ${formatCoins(wallet.data.dailyGrant)} Xu.`}</p>
        <Button busy={props.busy === 'daily'} onClick={props.onClaimDaily} disabled={props.busy !== '' || claimedToday || wallet.isError}>
          {claimedToday ? <><CheckCircle2 size={16} />Đã nhận</> : <><Gift size={16} />Điểm danh</>}
        </Button>
        <small className="wallet-daily-note">Làm mới vào 0 giờ mỗi ngày (giờ Việt Nam).</small>
      </section>
    </div>}
    <DailyMissions />
    <section className="surface wallet-ledger-card" aria-labelledby="xu-ledger-heading">
      <header className="wallet-card-heading"><div><h2 id="xu-ledger-heading">Biến động Xu</h2><p>Thưởng, cược và hoàn cược gần đây.</p></div></header>
      <HistoryFeedback queries={[ledger]} />
      {ledger.data?.length
        ? <ul className="wallet-list">{ledger.data.map(entry => <li key={entry.id}><div className="wallet-history-row"><span><strong>{entry.reason}</strong><small>{new Date(entry.createdAt).toLocaleString('vi-VN')}</small></span><em className={entry.amount >= 0 ? 'positive' : ''}>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)} Xu</em></div></li>)}</ul>
        : ledger.isSuccess && <EmptyState title="Chưa có giao dịch Xu" description="Điểm danh hoặc thắng trận để nhận Xu." />}
      <LoadMore queries={[ledger]} />
    </section>
  </div>
}

export default function WalletPage() {
  const account = useAppStore(state => state.account)
  const ready = useAppStore(state => state.sessionReady)
  const location = useLocation()
  if (!ready) return <Loading label="Đang kiểm tra phiên…" />
  if (!account || account.isGuest) {
    const next = encodeURIComponent(location.pathname + location.search + location.hash)
    return <section className="wallet-page"><div className="surface wallet-signin"><Coins size={36} /><h1>Ví của tôi</h1><p>Đăng nhập để nạp Vàng, nhận Xu và mua bộ skin.</p><Link className="btn primary" to={`/login?next=${next}`}>Đăng nhập</Link></div></section>
  }
  return <AccountWallet key={account.id} accountId={account.id} />
}

function AccountWallet({ accountId }: { accountId: string }) {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const destination = params.get('returnTo')
  const returnTo = destination?.startsWith('/shop?') ? destination : null
  const orderId = params.get('orderId')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const requestedTab = params.get('tab')
  const activeTab: WalletTab = TABS.some(tab => tab.key === requestedTab)
    ? requestedTab as WalletTab
    : (returnTo || orderId ? 'topup' : 'overview')
  const selectTab = (tab: WalletTab, selectedOrder?: string) => {
    const next = new URLSearchParams(params)
    next.set('tab', tab)
    if (selectedOrder) next.set('orderId', selectedOrder)
    setError('')
    setParams(next, { replace: true })
    tabRefs.current[TABS.findIndex(item => item.key === tab)]?.focus()
  }
  const inventory = useInventory()
  const balance = inventory.data?.balance
  const xuWallet = useXuWallet()
  const rate = xuWallet.data ? `1 Vàng = ${formatCoins(xuWallet.data.xuPerVang)} Xu` : ''
  const xuLedger = useWalletHistory<WalletEntry>('my-xu-ledger', accountId, '/xu/ledger')
  const ledger = useWalletHistory<WalletEntry>('my-wallet-ledger', accountId, '/cosmetics/wallet')
  const orders = useWalletHistory<TopupOrderView>('my-topups', accountId, '/payments/topups')
  const packages = useQuery({
    queryKey: ['topup-packages'],
    queryFn: ({ signal }) => platformApi<{ packages: TopupPackage[]; enabled: boolean }>('/payments/packages', undefined, 'GET', signal)
  })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [amountVang, setAmountVang] = useState('')
  const [historyFilter, setHistoryFilter] = useState<'all' | HistoryKind>('all')
  const dailyClaimed = xuWallet.data?.dailyClaimedToday
  const requestIds = useRef(new Map<string, string>())
  // Reuse an unresolved request only for the same account, operation and input.
  async function submitOnce<T>(operation: string, submit: (requestId: string) => Promise<T>) {
    const key = `wallet:${accountId}:${operation}`
    let requestId = requestIds.current.get(key)
    try { requestId ??= sessionStorage.getItem(key) ?? undefined } catch { /* Storage may be unavailable. */ }
    requestId ??= crypto.randomUUID()
    requestIds.current.set(key, requestId)
    try { sessionStorage.setItem(key, requestId) } catch { /* The in-memory ID still covers retries. */ }
    const result = await submit(requestId)
    requestIds.current.delete(key)
    try { sessionStorage.removeItem(key) } catch { /* Storage may be unavailable. */ }
    return result
  }

  const orderQuery = useQuery({
    queryKey: ['wallet-order', accountId, orderId],
    enabled: Boolean(orderId) && !busy,
    queryFn: ({ signal }) => platformApi<TopupOrderView>(`/payments/topups/${encodeURIComponent(orderId!)}`, undefined, 'GET', signal),
    staleTime: 3000,
    refetchInterval: query => query.state.data && isPendingOrder(query.state.data) ? 3000 : false
  })
  const activeOrder = orderQuery.data
  const historyRows = useMemo(
    () => buildHistoryRows(ledger.data, xuLedger.data, orders.data),
    [ledger.data, xuLedger.data, orders.data]
  )
  const filteredRows = historyFilter === 'all' ? historyRows : historyRows.filter(row => row.kind === historyFilter)
  const sources = { vang: ledger, xu: xuLedger, topup: orders }
  const allQueries = Object.values(sources)
  const filteredQueries = historyFilter === 'all' ? allQueries : [sources[historyFilter]]
  const pendingOrder = activeOrder && isPendingOrder(activeOrder)
    ? activeOrder
    : orders.data?.find(order => order.id !== activeOrder?.id && isPendingOrder(order))
  const disableTopup = Boolean(busy || pendingOrder || orders.isLoading || orderQuery.isLoading)
  const invalidateWallets = () => Promise.all(
    Array.from(new Set([...xuInvalidationKeys(), 'my-topups'])).map(key => queryClient.invalidateQueries({ queryKey: [key] }))
  )
  const exchange = async () => {
    const amount = Number(amountVang)
    if (busy || !xuWallet.data || xuWallet.isError) return
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) { setError('Nhập số Vàng nguyên từ 1 đến 100.000.'); return }
    setBusy('exchange'); setError('')
    try {
      const result = await submitOnce(`exchange:${amount}`, requestId =>
        platformApi<XuExchangeResult>('/xu/exchange', { amountVang: amount, requestId }))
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
      await invalidateWallets()
      toast(result.alreadyClaimed ? 'Hôm nay bạn đã điểm danh rồi.' : `Đã điểm danh: +${formatCoins(result.credited)} Xu.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không điểm danh được.')
    } finally { setBusy('') }
  }

  // Reconcile a completed payment whether it came from polling, PayOS or a manual refresh.
  const previousOrder = useRef<TopupOrderView | undefined>(undefined)
  useEffect(() => {
    const previous = previousOrder.current
    previousOrder.current = activeOrder
    if (!activeOrder || isPendingOrder(activeOrder)) return
    if (previous?.id === activeOrder.id && previous.status === activeOrder.status) return
    if (previous?.id === activeOrder.id && isPendingOrder(previous) && activeOrder.status === 'PAID') {
      toast(`Đã cộng ${formatCoins(activeOrder.coins)} Vàng vào ví.`)
    }
    void invalidateWallets()
  }, [activeOrder])

  const selectOrder = (order: TopupOrderView) => {
    queryClient.setQueryData(['wallet-order', accountId, order.id], order)
    selectTab('topup', order.id)
  }

  const createTopup = async (pkg: TopupPackage) => {
    if (disableTopup) return
    setBusy(pkg.id); setError('')
    try {
      const order = await submitOnce(`topup:${pkg.id}`, requestId =>
        platformApi<TopupOrderView>('/payments/topups', { packageId: pkg.id, requestId }))
      selectOrder(order)
      if (isPendingOrder(order)) await queryClient.invalidateQueries({ queryKey: ['my-topups'] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không tạo được đơn nạp.')
    } finally { setBusy('') }
  }
  const act = async (kind: 'cancel' | 'simulate' | 'refresh') => {
    if (!activeOrder || busy) return
    const queryKey = ['wallet-order', accountId, activeOrder.id]
    setBusy(kind); setError('')
    try {
      await queryClient.cancelQueries({ queryKey })
      const order = kind === 'refresh'
        ? await platformApi<TopupOrderView>(`/payments/topups/${activeOrder.id}`)
        : kind === 'cancel'
          ? await platformApi<TopupOrderView>(`/payments/topups/${activeOrder.id}/cancel`, {})
          : (await platformApi<{ order: TopupOrderView }>(`/payments/topups/${activeOrder.id}/simulate`, {})).order
      queryClient.setQueryData(queryKey, order)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không cập nhật được đơn nạp.')
    } finally { setBusy('') }
  }

  const heldXu = xuWallet.data?.held ?? 0
  return <section className="wallet-page">
    <header className="wallet-hero">
      <div className="wallet-hero-copy">
        <span className="eyebrow">VÍ DÙNG CHUNG</span>
        <h1>Ví của tôi</h1>
        <p>Vàng để mua skin, Xu để vào bàn chơi thường.{rate && ` ${rate}.`}</p>
      </div>
      <div className="wallet-hero-balances">
        <article className="wallet-balance-card is-vang">
          <span className="wallet-balance-icon"><Coins size={20} /></span>
          <div><small>Vàng</small><strong data-testid="wallet-balance">{balance === undefined ? '—' : formatCoins(balance)}</strong><em>Mua skin</em></div>
        </article>
        <article className="wallet-balance-card is-xu">
          <span className="wallet-balance-icon"><Sparkles size={20} /></span>
          <div><small>Xu</small><strong>{xuWallet.data ? formatCoins(xuWallet.data.balance) : '—'}</strong><em>{heldXu > 0 ? `Đang khóa ${formatCoins(heldXu)}` : 'Chơi thường'}</em></div>
        </article>
      </div>
    </header>
    {(inventory.isLoading || xuWallet.isLoading) && <Loading label="Đang tải số dư…" />}
    {inventory.error && <ErrorState message={`Ví Vàng: ${inventory.error.message}`} retry={() => void inventory.refetch()} />}
    {xuWallet.error && <ErrorState message={`Ví Xu: ${xuWallet.error.message}`} retry={() => void xuWallet.refetch()} />}

    <div className="segmented-tabs wallet-tabs" role="tablist" aria-label="Ví của tôi">
      {TABS.map(({ key, label, icon: Icon }, index) => <button
        key={key}
        ref={node => { tabRefs.current[index] = node }}
        type="button"
        role="tab"
        id={`wallet-tab-${key}`}
        aria-selected={activeTab === key}
        aria-controls="wallet-panel"
        tabIndex={activeTab === key ? 0 : -1}
        className={activeTab === key ? 'active' : ''}
        onClick={() => selectTab(key)}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
          selectTab(TABS[next].key)
        }}
      ><Icon size={15} />{label}</button>)}
    </div>

    <div className="wallet-tab-panel" role="tabpanel" id="wallet-panel" tabIndex={0} aria-labelledby={`wallet-tab-${activeTab}`}>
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
            <p>{rate && `${rate}. `}Xu dùng để vào bàn chơi thường.</p>
            <Button variant="secondary" onClick={() => selectTab('xu')}>Đổi sang Xu</Button>
          </article>
          <article className={`surface wallet-action-card ${dailyClaimed ? 'is-claimed' : ''}`}>
            <span className="wallet-card-icon">{dailyClaimed ? <CheckCircle2 size={19} /> : <Gift size={19} />}</span>
            <h2>{dailyClaimed ? 'Đã nhận quà hôm nay' : 'Quà mỗi ngày'}</h2>
            {xuWallet.data && <p>{dailyClaimed ? `Bạn đã điểm danh và nhận ${formatCoins(xuWallet.data.dailyGrant)} Xu. Mai quay lại nhận tiếp.` : `Điểm danh nhận ${formatCoins(xuWallet.data.dailyGrant)} Xu, mỗi ngày một lần.`}</p>}
            <Button busy={busy === 'daily'} disabled={busy !== '' || !xuWallet.isSuccess || dailyClaimed} onClick={() => void claimDaily()}>{dailyClaimed ? <><CheckCircle2 size={15} />Đã nhận</> : 'Điểm danh ngay'}</Button>
          </article>
        </div>
        <DailyMissions />
        {packages.error && <ErrorState message={packages.error.message} retry={() => void packages.refetch()} />}
        {packages.data?.enabled && packages.data.packages.length > 0 && <section className="surface wallet-quick-topup" aria-label="Nạp nhanh">
          <div><span className="wallet-card-icon"><Coins size={18} /></span><strong>Nạp nhanh</strong></div>
          <div className="wallet-quick-topup-actions">
            {packages.data.packages.slice(0, 4).map(pkg => <Button key={pkg.id} variant="secondary" busy={busy === pkg.id} disabled={disableTopup} onClick={() => void createTopup(pkg)}>Nạp {formatCoins(pkg.coins)} Vàng</Button>)}
          </div>
        </section>}
        <section className="surface wallet-recent" aria-labelledby="wallet-recent-heading">
          <header className="wallet-card-heading">
            <div><h2 id="wallet-recent-heading">Hoạt động gần đây</h2><p>Vàng, Xu và đơn nạp mới nhất của bạn.</p></div>
            <button type="button" className="wallet-text-link" onClick={() => selectTab('history')}>Xem tất cả</button>
          </header>
          <HistoryFeedback queries={allQueries} />
          {(historyRows.length > 0 || allQueries.every(query => query.isSuccess)) &&
            <HistoryList rows={historyRows.slice(0, 6)} onSelectOrder={selectOrder} emptyTitle="Chưa có hoạt động" emptyDescription="Nạp Vàng, đổi Xu hoặc chơi một ván để bắt đầu." />}
        </section>
      </>}

      {activeTab === 'topup' && <>
        {packages.isLoading ? <Loading label="Đang tải gói nạp…" /> : packages.error ? <ErrorState message={packages.error.message} retry={() => void packages.refetch()} /> : <>
          {!packages.data?.enabled && <p className="field-error" role="alert">Nạp Vàng qua PayOS tạm ngừng; các đơn đã tạo vẫn được xử lý.</p>}
          {packages.data?.enabled && !packages.data.packages.length && <EmptyState title="Chưa có gói nạp" />}
          <div className="topup-packages" role="group" aria-label="Chọn gói nạp">
            {(packages.data?.packages ?? []).map(pkg => <article key={pkg.id} className="topup-package surface">
              <strong>{formatVnd(pkg.amountVnd)}</strong><span><Coins size={15} />{formatCoins(pkg.coins)} Vàng</span>
              <Button busy={busy === pkg.id} disabled={!packages.data?.enabled || disableTopup} onClick={() => void createTopup(pkg)}>Nạp {formatCoins(pkg.coins)} Vàng</Button>
            </article>)}
          </div>
        </>}
        {orderQuery.isLoading && <Loading label="Đang tải đơn nạp…" />}
        {orderQuery.error && <ErrorState message={orderQuery.error.message} retry={() => void orderQuery.refetch()} />}
        {pendingOrder && pendingOrder.id !== activeOrder?.id && <Button variant="secondary" onClick={() => selectOrder(pendingOrder)}>Xem đơn đang chờ thanh toán · {pendingOrder.orderCode}</Button>}
        {activeOrder && <TopupOrderCard order={activeOrder} busy={busy} returnTo={returnTo} onAct={act} />}
        <section className="surface wallet-list-card" aria-labelledby="topup-history-heading">
          <header className="wallet-card-heading"><div><h2 id="topup-history-heading">Đơn nạp</h2><p>Bấm một đơn để xem mã QR và trạng thái.</p></div></header>
          <HistoryFeedback queries={[orders]} />
          {orders.data?.length
            ? <ul className="wallet-list">{orders.data.map(order => <li key={order.id}><button type="button" disabled={Boolean(busy)} onClick={() => selectOrder(order)}><span><strong>{formatVnd(order.amountVnd)} → {formatCoins(order.coins)} Vàng</strong><small>{new Date(order.createdAt).toLocaleString('vi-VN')} · {order.orderCode}</small></span><em>{STATUS_LABELS[order.status] ?? order.status}</em></button></li>)}</ul>
            : orders.isSuccess && <EmptyState title="Chưa có đơn nạp" description="Chọn một gói nạp phía trên để bắt đầu." />}
          <LoadMore queries={[orders]} />
        </section>
      </>}

      {activeTab === 'xu' && <XuPanel
        wallet={xuWallet}
        ledger={xuLedger}
        amountVang={amountVang}
        onAmountChange={setAmountVang}
        busy={busy}
        onExchange={() => void exchange()}
        onClaimDaily={() => void claimDaily()}
        vangBalance={balance}
      />}

      {activeTab === 'history' && <section className="surface wallet-history-card" aria-labelledby="wallet-history-heading">
        <header className="wallet-card-heading">
          <div><h2 id="wallet-history-heading">Lịch sử giao dịch</h2><p>Tất cả biến động Vàng, Xu và đơn nạp trong một chỗ.</p></div>
          <span className="wallet-history-count">{formatCoins(filteredRows.length)} mục đang xem</span>
        </header>
        <div className="wallet-filters" role="group" aria-label="Lọc lịch sử">
          {([['all', 'Tất cả'], ['vang', 'Vàng'], ['xu', 'Xu'], ['topup', 'Đơn nạp']] as const).map(([key, label]) =>
            <button key={key} type="button" className={historyFilter === key ? 'active' : ''} aria-pressed={historyFilter === key} onClick={() => setHistoryFilter(key)}>{label}</button>)}
        </div>
        <HistoryFeedback queries={filteredQueries} />
        {(filteredRows.length > 0 || filteredQueries.every(query => query.isSuccess)) &&
          <HistoryList rows={filteredRows} onSelectOrder={selectOrder} emptyTitle="Chưa có giao dịch phù hợp" emptyDescription="Thử bộ lọc khác hoặc chơi một ván để có giao dịch mới." />}
        <LoadMore queries={filteredQueries} />
      </section>}
    </div>
  </section>
}
