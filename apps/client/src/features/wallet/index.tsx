import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Coins, ExternalLink, QrCode, RefreshCw, XCircle } from 'lucide-react'
import type { TopupOrderView, TopupPackage, WalletEntry } from '@multigame/contracts/cosmetics'
import { platformApi } from '../../services/api'
import { useAppStore } from '../../stores/app.store'
import { queryClient } from '../../lib/query-client'
import { toast } from '../../stores/feedback.store'
import { Button } from '../../components/ui/Button'
import { Loading, ErrorState, EmptyState } from '../../components/feedback/Feedback'
import { Field } from '../../components/ui/Field'
import { formatCoins } from '../cosmetics/constants'
import { useInventory } from '../cosmetics/hooks/useCosmetics'
import { useXuLedger, useXuWallet, xuInvalidationKeys } from '../xu/hooks'

type XuExchangeResult = { exchangedVang: number; creditedXu: number; balance: number; xuBalance: number; replayed: boolean }
type XuDailyResult = { alreadyClaimed: boolean; credited: number; xuBalance: number }

function XuWalletSection() {
  const xuWallet = useXuWallet()
  const xuLedger = useXuLedger()
  const [amountVang, setAmountVang] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const invalidate = () => Promise.all(xuInvalidationKeys().map(key => queryClient.invalidateQueries({ queryKey: [key] })))
  const exchange = async () => {
    const amount = Number(amountVang)
    if (!Number.isInteger(amount) || amount < 1) { setError('Nhập số Vàng nguyên từ 1 trở lên.'); return }
    setBusy('exchange'); setError('')
    try {
      const result = await platformApi<XuExchangeResult>('/xu/exchange', { amountVang: amount, requestId: crypto.randomUUID() })
      await invalidate()
      toast(`Đã đổi ${formatCoins(result.exchangedVang)} Vàng thành ${formatCoins(result.creditedXu)} Xu.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không đổi được Vàng sang Xu.')
    } finally { setBusy('') }
  }
  const claimDaily = async () => {
    setBusy('daily'); setError('')
    try {
      const result = await platformApi<XuDailyResult>('/xu/daily-claim', {})
      await invalidate()
      toast(result.alreadyClaimed ? 'Hôm nay bạn đã điểm danh rồi.' : `Đã điểm danh: +${formatCoins(result.credited)} Xu.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không điểm danh được.')
    } finally { setBusy('') }
  }
  return <section className="surface xu-wallet-section" aria-labelledby="xu-wallet-heading">
    <header><h2 id="xu-wallet-heading">Ví Xu chơi thường</h2>
      {xuWallet.isLoading ? <Loading label="Đang tải ví Xu…" /> : xuWallet.error ? <ErrorState message={xuWallet.error.message} retry={() => void xuWallet.refetch()} /> :
        <span aria-label={`Số dư Xu ${xuWallet.data?.balance ?? 0}`}><Coins size={16} /> <strong data-testid="xu-balance">{formatCoins(xuWallet.data?.balance ?? 0)} Xu</strong>{(xuWallet.data?.held ?? 0) > 0 ? ` · đang khóa ${formatCoins(xuWallet.data!.held)} Xu` : ''}</span>}
    </header>
    <p>Xu dùng để đặt cược trong phòng thường Caro, Cờ vua và Cờ tướng (phòng xếp hạng miễn phí). Tỉ lệ đổi: <strong>1 Vàng = 1.000 Xu</strong>.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="xu-wallet-actions">
      <form onSubmit={event => { event.preventDefault(); void exchange() }}>
        <Field id="xu-exchange-amount" label="Số Vàng muốn đổi">
          <input id="xu-exchange-amount" type="number" min={1} step={1} value={amountVang} onChange={event => setAmountVang(event.target.value)} placeholder="Ví dụ: 5" />
        </Field>
        <Button type="submit" variant="secondary" busy={busy === 'exchange'} disabled={busy !== '' || !amountVang}>Đổi sang Xu</Button>
      </form>
      <Button busy={busy === 'daily'} onClick={() => void claimDaily()} disabled={busy !== ''}>Điểm danh +1.000 Xu</Button>
    </div>
    <h3>Biến động Xu</h3>
    {xuLedger.isLoading ? <Loading /> : xuLedger.error ? <ErrorState message={xuLedger.error.message} retry={() => void xuLedger.refetch()} /> : xuLedger.data?.items.length ? <ul className="wallet-list">{xuLedger.data.items.map(entry => <li key={entry.id}><span><strong>{entry.reason}</strong><small>{new Date(entry.createdAt).toLocaleString('vi-VN')}</small></span><em className={entry.amount >= 0 ? 'positive' : ''}>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)} Xu</em></li>)}</ul> : <EmptyState title="Chưa có giao dịch Xu" description="Điểm danh hoặc thắng trận để nhận Xu." />}
  </section>
}

const STATUS_LABELS: Record<string, string> = {
  CREATING: 'Đang tạo đơn', PENDING: 'Chờ thanh toán', PAID: 'Đã thanh toán và cộng Vàng',
  CANCELLED: 'Đã hủy', EXPIRED: 'Đã hết hạn', FAILED: 'Thất bại', REVIEW_REQUIRED: 'Cần kiểm tra giao dịch'
}
const formatVnd = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + 'đ'

export default function WalletPage() {
  const account = useAppStore(state => state.account)
  const [params] = useSearchParams()
  const returnTo = params.get('returnTo')
  const inventory = useInventory()
  const balance = inventory.data?.balance ?? 0
  const packages = useQuery({
    queryKey: ['topup-packages'],
    queryFn: ({ signal }) => platformApi<{ packages: TopupPackage[]; enabled: boolean }>('/payments/packages', undefined, 'GET', signal)
  })
  const orders = useQuery({
    queryKey: ['my-topups', account?.id],
    enabled: Boolean(account && !account.isGuest),
    queryFn: ({ signal }) => platformApi<{ items: TopupOrderView[] }>('/payments/topups?pageSize=20', undefined, 'GET', signal)
  })
  const ledger = useQuery({
    queryKey: ['my-wallet-ledger', account?.id],
    enabled: Boolean(account && !account.isGuest),
    queryFn: ({ signal }) => platformApi<{ items: WalletEntry[] }>('/cosmetics/wallet?pageSize=20', undefined, 'GET', signal)
  })
  const [activeOrder, setActiveOrder] = useState<TopupOrderView | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const requestIds = useRef(new Map<string, string>())
  const requestIdFor = (packageId: string) => {
    const existing = requestIds.current.get(packageId)
    if (existing) return existing
    const created = crypto.randomUUID()
    requestIds.current.set(packageId, created)
    return created
  }

  // Resume a pending order after reload/return from PayOS and poll until settled.
  const resumedOrderId = params.get('orderId')
  useEffect(() => {
    if (!resumedOrderId || !account || account.isGuest) return
    let cancelled = false
    platformApi<TopupOrderView>(`/payments/topups/${resumedOrderId}`).then(order => { if (!cancelled) setActiveOrder(order) }).catch(() => undefined)
    return () => { cancelled = true }
  }, [account, resumedOrderId])

  useEffect(() => {
    if (!activeOrder || (activeOrder.status !== 'PENDING' && activeOrder.status !== 'CREATING')) return
    const timer = setInterval(async () => {
      try {
        const fresh = await platformApi<TopupOrderView>(`/payments/topups/${activeOrder.id}`)
        setActiveOrder(fresh)
        if (fresh.status === 'PAID') {
          clearInterval(timer)
          await Promise.all(['cosmetics-inventory', 'my-topups', 'my-wallet-ledger'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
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
      await Promise.all(['cosmetics-inventory', 'my-topups', 'my-wallet-ledger'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
      if (order.status === 'PAID') toast(`Đã cộng ${formatCoins(order.coins)} Vàng vào ví.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không cập nhật được đơn nạp.')
    } finally { setBusy('') }
  }

  if (!account || account.isGuest) {
    return <section className="wallet-page"><div className="surface wallet-signin"><Coins size={36} /><h1>Ví Vàng</h1><p>Đăng nhập để nạp Vàng và mua bộ skin.</p><Link className="btn primary" to="/login?next=%2Fwallet">Đăng nhập</Link></div></section>
  }
  const isMock = activeOrder?.checkoutUrl?.includes('mockPay=1') ?? false
  return <section className="wallet-page">
    <header className="shop-heading"><div><span className="eyebrow">VÍ VÀNG DÙNG CHUNG</span><h1>Ví của tôi</h1><p>Nạp VND qua PayOS để nhận Vàng mua bộ skin cho mọi game. Tỷ lệ: 10.000đ = 80 Vàng.</p></div>
      <div className="shop-wallet" aria-label={`Số dư ${balance} Vàng`}><Coins size={21} /><span><small>Số dư của bạn</small><strong data-testid="wallet-balance">{formatCoins(balance)} <em>Vàng</em></strong></span></div>
    </header>
    {error && <p className="field-error" role="alert">{error}</p>}
    {packages.isLoading ? <Loading label="Đang tải gói nạp…" /> : packages.error ? <ErrorState message={packages.error.message} retry={() => void packages.refetch()} /> : <>
      {!packages.data?.enabled && <p className="field-error" role="alert">Nạp Vàng qua PayOS tạm ngừng; các đơn đã tạo vẫn được xử lý.</p>}
      <div className="topup-packages" role="group" aria-label="Chọn gói nạp">
        {(packages.data?.packages ?? []).map(pkg => <article key={pkg.id} className="topup-package surface">
          <strong>{formatVnd(pkg.amountVnd)}</strong><span><Coins size={15} />{formatCoins(pkg.coins)} Vàng</span>
          <Button busy={busy === pkg.id} disabled={!packages.data?.enabled || Boolean(activeOrder && (activeOrder.status === 'PENDING' || activeOrder.status === 'CREATING'))} onClick={() => void createTopup(pkg)}>Nạp {formatCoins(pkg.coins)} Vàng</Button>
        </article>)}
      </div>
    </>}
    {activeOrder && <section className="surface topup-status" aria-live="polite">
      <header><div><h2>{STATUS_LABELS[activeOrder.status] ?? activeOrder.status}</h2><p>Mã đơn {activeOrder.orderCode} · {formatVnd(activeOrder.amountVnd)} → {formatCoins(activeOrder.coins)} Vàng{activeOrder.expiresAt ? ` · Hạn ${new Date(activeOrder.expiresAt).toLocaleString('vi-VN')}` : ''}</p></div>
        <span className={`topup-status-badge status-${activeOrder.status.toLowerCase()}`}>{activeOrder.status}</span></header>
      {(activeOrder.status === 'PENDING' || activeOrder.status === 'CREATING') && <div className="topup-actions">
        {activeOrder.qrCode && (activeOrder.qrCode.startsWith('data:') || activeOrder.qrCode.startsWith('http')) && <img className="topup-qr" src={activeOrder.qrCode} alt="Mã QR thanh toán PayOS" />}
        {!activeOrder.qrCode && <QrCode size={48} aria-hidden />}
        {activeOrder.checkoutUrl && <a className="btn primary" href={activeOrder.checkoutUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />Mở trang thanh toán PayOS</a>}
        <Button variant="secondary" busy={busy === 'refresh'} onClick={() => void act('refresh')}><RefreshCw size={15} />Kiểm tra trạng thái</Button>
        <Button variant="ghost" busy={busy === 'cancel'} onClick={() => void act('cancel')}><XCircle size={15} />Hủy đơn</Button>
        {isMock && <Button variant="secondary" busy={busy === 'simulate'} onClick={() => void act('simulate')}>Mô phỏng thanh toán hoàn tất</Button>}
      </div>}
      {activeOrder.status === 'PAID' && <p className="topup-done">Vàng đã được cộng vào ví.{returnTo ? <> <Link to={returnTo}>Quay lại bộ đang xem</Link></> : <> <Link to="/shop">Tới cửa hàng</Link></>}</p>}
      {activeOrder.status === 'REVIEW_REQUIRED' && <p className="field-error" role="alert">Giao dịch cần được kiểm tra; vui lòng giữ mã đơn và liên hệ quản trị nếu đã chuyển tiền.</p>}
    </section>}
    <XuWalletSection />
    <div className="wallet-history-grid">
      <section className="surface" aria-labelledby="topup-history-heading"><h2 id="topup-history-heading">Đơn nạp</h2>
        {orders.isLoading ? <Loading /> : orders.error ? <ErrorState message={orders.error.message} retry={() => void orders.refetch()} /> : orders.data?.items.length ? <ul className="wallet-list">{orders.data.items.map(order => <li key={order.id}><button type="button" onClick={() => setActiveOrder(order)}><span><strong>{formatVnd(order.amountVnd)} → {formatCoins(order.coins)} Vàng</strong><small>{new Date(order.createdAt).toLocaleString('vi-VN')} · {order.orderCode}</small></span><em>{STATUS_LABELS[order.status] ?? order.status}</em></button></li>)}</ul> : <EmptyState title="Chưa có đơn nạp" description="Chọn một gói nạp phía trên để bắt đầu." />}
      </section>
      <section className="surface" aria-labelledby="coin-history-heading"><h2 id="coin-history-heading">Biến động Vàng</h2>
        {ledger.isLoading ? <Loading /> : ledger.error ? <ErrorState message={ledger.error.message} retry={() => void ledger.refetch()} /> : ledger.data?.items.length ? <ul className="wallet-list">{ledger.data.items.map(entry => <li key={entry.id}><span><strong>{entry.reason}</strong><small>{new Date(entry.createdAt).toLocaleString('vi-VN')}</small></span><em className={entry.amount >= 0 ? 'positive' : ''}>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)} Vàng</em></li>)}</ul> : <EmptyState title="Chưa có giao dịch Vàng" />}
      </section>
    </div>
  </section>
}
