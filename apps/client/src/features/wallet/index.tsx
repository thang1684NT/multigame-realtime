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
import { formatCoins } from '../cosmetics/constants'
import { useInventory } from '../cosmetics/hooks/useCosmetics'

const STATUS_LABELS: Record<string, string> = {
  CREATING: 'Đang tạo đơn', PENDING: 'Chờ thanh toán', PAID: 'Đã thanh toán và cộng xu',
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
          toast(`Đã cộng ${formatCoins(fresh.coins)} xu vào ví.`)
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
      if (order.status === 'PAID') toast(`Đã cộng ${formatCoins(order.coins)} xu vào ví.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không cập nhật được đơn nạp.')
    } finally { setBusy('') }
  }

  if (!account || account.isGuest) {
    return <section className="wallet-page"><div className="surface wallet-signin"><Coins size={36} /><h1>Ví xu</h1><p>Đăng nhập để nạp xu và mua bộ skin.</p><Link className="btn primary" to="/login?next=%2Fwallet">Đăng nhập</Link></div></section>
  }
  const isMock = activeOrder?.checkoutUrl?.includes('mockPay=1') ?? false
  return <section className="wallet-page">
    <header className="shop-heading"><div><span className="eyebrow">VÍ XU DÙNG CHUNG</span><h1>Ví của tôi</h1><p>Nạp VND qua PayOS để nhận xu mua bộ skin cho mọi game. Tỷ lệ: 10.000đ = 80 xu.</p></div>
      <div className="shop-wallet" aria-label={`Số dư ${balance} xu`}><Coins size={21} /><span><small>Số dư của bạn</small><strong data-testid="wallet-balance">{formatCoins(balance)} <em>xu</em></strong></span></div>
    </header>
    {error && <p className="field-error" role="alert">{error}</p>}
    {packages.isLoading ? <Loading label="Đang tải gói nạp…" /> : packages.error ? <ErrorState message={packages.error.message} retry={() => void packages.refetch()} /> : <>
      {!packages.data?.enabled && <p className="field-error" role="alert">Nạp xu qua PayOS tạm ngừng; các đơn đã tạo vẫn được xử lý.</p>}
      <div className="topup-packages" role="group" aria-label="Chọn gói nạp">
        {(packages.data?.packages ?? []).map(pkg => <article key={pkg.id} className="topup-package surface">
          <strong>{formatVnd(pkg.amountVnd)}</strong><span><Coins size={15} />{formatCoins(pkg.coins)} xu</span>
          <Button busy={busy === pkg.id} disabled={!packages.data?.enabled || Boolean(activeOrder && (activeOrder.status === 'PENDING' || activeOrder.status === 'CREATING'))} onClick={() => void createTopup(pkg)}>Nạp {formatCoins(pkg.coins)} xu</Button>
        </article>)}
      </div>
    </>}
    {activeOrder && <section className="surface topup-status" aria-live="polite">
      <header><div><h2>{STATUS_LABELS[activeOrder.status] ?? activeOrder.status}</h2><p>Mã đơn {activeOrder.orderCode} · {formatVnd(activeOrder.amountVnd)} → {formatCoins(activeOrder.coins)} xu{activeOrder.expiresAt ? ` · Hạn ${new Date(activeOrder.expiresAt).toLocaleString('vi-VN')}` : ''}</p></div>
        <span className={`topup-status-badge status-${activeOrder.status.toLowerCase()}`}>{activeOrder.status}</span></header>
      {(activeOrder.status === 'PENDING' || activeOrder.status === 'CREATING') && <div className="topup-actions">
        {activeOrder.qrCode && (activeOrder.qrCode.startsWith('data:') || activeOrder.qrCode.startsWith('http')) && <img className="topup-qr" src={activeOrder.qrCode} alt="Mã QR thanh toán PayOS" />}
        {!activeOrder.qrCode && <QrCode size={48} aria-hidden />}
        {activeOrder.checkoutUrl && <a className="btn primary" href={activeOrder.checkoutUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />Mở trang thanh toán PayOS</a>}
        <Button variant="secondary" busy={busy === 'refresh'} onClick={() => void act('refresh')}><RefreshCw size={15} />Kiểm tra trạng thái</Button>
        <Button variant="ghost" busy={busy === 'cancel'} onClick={() => void act('cancel')}><XCircle size={15} />Hủy đơn</Button>
        {isMock && <Button variant="secondary" busy={busy === 'simulate'} onClick={() => void act('simulate')}>Mô phỏng thanh toán hoàn tất</Button>}
      </div>}
      {activeOrder.status === 'PAID' && <p className="topup-done">Xu đã được cộng vào ví.{returnTo ? <> <Link to={returnTo}>Quay lại bộ đang xem</Link></> : <> <Link to="/shop">Tới cửa hàng</Link></>}</p>}
      {activeOrder.status === 'REVIEW_REQUIRED' && <p className="field-error" role="alert">Giao dịch cần được kiểm tra; vui lòng giữ mã đơn và liên hệ quản trị nếu đã chuyển tiền.</p>}
    </section>}
    <div className="wallet-history-grid">
      <section className="surface" aria-labelledby="topup-history-heading"><h2 id="topup-history-heading">Đơn nạp</h2>
        {orders.isLoading ? <Loading /> : orders.error ? <ErrorState message={orders.error.message} retry={() => void orders.refetch()} /> : orders.data?.items.length ? <ul className="wallet-list">{orders.data.items.map(order => <li key={order.id}><button type="button" onClick={() => setActiveOrder(order)}><span><strong>{formatVnd(order.amountVnd)} → {formatCoins(order.coins)} xu</strong><small>{new Date(order.createdAt).toLocaleString('vi-VN')} · {order.orderCode}</small></span><em>{STATUS_LABELS[order.status] ?? order.status}</em></button></li>)}</ul> : <EmptyState title="Chưa có đơn nạp" description="Chọn một gói nạp phía trên để bắt đầu." />}
      </section>
      <section className="surface" aria-labelledby="coin-history-heading"><h2 id="coin-history-heading">Biến động xu</h2>
        {ledger.isLoading ? <Loading /> : ledger.error ? <ErrorState message={ledger.error.message} retry={() => void ledger.refetch()} /> : ledger.data?.items.length ? <ul className="wallet-list">{ledger.data.items.map(entry => <li key={entry.id}><span><strong>{entry.reason}</strong><small>{new Date(entry.createdAt).toLocaleString('vi-VN')}</small></span><em className={entry.amount >= 0 ? 'positive' : ''}>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)} xu</em></li>)}</ul> : <EmptyState title="Chưa có giao dịch xu" />}
      </section>
    </div>
  </section>
}
