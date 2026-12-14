import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, Coins, Crown, Frame, Grid2X2, Package, ShoppingBag, Sparkles, UserRound, Volume2, Zap } from 'lucide-react'
import type { BundleQuote, SkinBundle, SkinCategory, SkinGame, SkinItem, SkinLoadout } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAppStore } from '../../stores/app.store'
import { platformApi } from '../../services/api'
import { queryClient } from '../../lib/query-client'
import { toast } from '../../stores/feedback.store'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Loading, ErrorState, EmptyState } from '../../components/feedback/Feedback'
import { CATEGORY_LABELS, RARITY_LABELS, formatCoins } from './constants'
import { useInventory } from './hooks/useCosmetics'
import { SkinPreview } from './components/SkinPreview'
import { resolveXiangqiSkin, XiangqiSkinPreview } from '../xiangqi-skins'
import { mediaUrl } from '../../utils/media'
import { Inventory } from './components/Inventory'

const GAME_TABS: Array<{ value: SkinGame; label: string }> = [
  { value: 'CHESS', label: 'Cờ vua' },
  { value: 'XIANGQI', label: 'Cờ tướng' },
  { value: 'UNO', label: 'MỘT!' }
]
const gameLabel = (game: SkinGame) => game === 'XIANGQI' ? 'Cờ tướng' : game === 'UNO' ? 'MỘT!' : 'Cờ vua'
const CATEGORY_ICONS: Record<string, typeof Grid2X2> = {
  BOARD: Grid2X2, PIECES: Crown, MOVE_EFFECT: Sparkles, CAPTURE_EFFECT: Zap, SOUND: Volume2,
  BOARD_FRAME: Frame, PLAYER_FRAME: UserRound,
  XQ_BOARD: Grid2X2, XQ_PIECES: Crown, XQ_MOVE_EFFECT: Sparkles, XQ_CAPTURE_EFFECT: Zap, XQ_SOUND: Volume2,
  XQ_BOARD_FRAME: Frame, XQ_PLAYER_FRAME: UserRound,
  UNO_TABLE: Grid2X2, UNO_CARDS: Package, UNO_UI: Sparkles, UNO_SOUND: Volume2
}
const categoryIcon = (category: string) => CATEGORY_ICONS[category] ?? Package
const SHORT_CATEGORY_LABELS: Record<string, string> = {
  BOARD: 'Bàn cờ', PIECES: 'Quân cờ', MOVE_EFFECT: 'Nước đi', CAPTURE_EFFECT: 'Ăn quân', SOUND: 'Âm thanh',
  BOARD_FRAME: 'Khung bàn', PLAYER_FRAME: 'Khung người chơi',
  XQ_BOARD: 'Bàn cờ', XQ_PIECES: 'Quân cờ', XQ_MOVE_EFFECT: 'Nước đi', XQ_CAPTURE_EFFECT: 'Ăn quân', XQ_SOUND: 'Âm thanh',
  XQ_BOARD_FRAME: 'Khung bàn', XQ_PLAYER_FRAME: 'Khung người chơi',
  UNO_TABLE: 'Bàn', UNO_CARDS: 'Bộ bài', UNO_UI: 'Giao diện', UNO_SOUND: 'Âm thanh'
}
const NAME_PREFIXES = [
  'Khung người chơi', 'Hiệu ứng nước đi tướng', 'Hiệu ứng ăn quân tướng', 'Hiệu ứng nước đi', 'Hiệu ứng ăn quân',
  'Âm thanh cờ tướng', 'Khung bàn tướng', 'Bàn cờ tướng', 'Quân cờ tướng', 'Khung bàn', 'Bàn cờ', 'Quân cờ',
  'Âm thanh', 'Ăn quân', 'Nước đi'
]
/** "Bàn cờ Thủy Mặc" (XQ_BOARD) -> "Bàn cờ: Thủy Mặc" — no repeated "tướng", no duplicated words. */
function shortItemTitle(item: SkinItem): string {
  const short = SHORT_CATEGORY_LABELS[item.category] ?? CATEGORY_LABELS[item.category as SkinCategory]
  const name = item.name.trim()
  const prefix = NAME_PREFIXES.find(candidate => name.toLowerCase().startsWith(candidate.toLowerCase()))
  const rest = prefix ? name.slice(prefix.length).replace(/^[\s:·-]+/, '').trim() : name
  return rest && rest.toLowerCase() !== short.toLowerCase() ? `${short}: ${rest}` : short
}

/** Single skins flagged acceptsXu can be bought with casual-play Xu instead of Vang. */
function XuSkinShopSection({ game }: { game: SkinGame }) {
  const account = useAppStore(state => state.account)
  const registered = Boolean(account && !account.isGuest)
  const inventory = useInventory()
  const catalog = useApiQuery<{ items: SkinItem[] }>('cosmetics-catalog', '/cosmetics/catalog?pageSize=100')
  const [pending, setPending] = useState<SkinItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ownedIds = new Set((inventory.data?.items ?? []).map(entry => entry.skin.id))
  const xuBalance = inventory.data?.xuBalance ?? 0
  const items = (catalog.data?.items ?? []).filter(item =>
    item.acceptsXu && item.sellIndividually && item.xuPrice > 0 && !ownedIds.has(item.id)
    && ((item.game || (item.category.startsWith('XQ_') ? 'XIANGQI' : 'CHESS')) === game))
  if (catalog.isLoading) return <Loading label="Đang tải skin bán bằng Xu…" />
  if (catalog.error) return <ErrorState message={catalog.error.message} retry={() => void catalog.refetch()} />
  if (!items.length) return null
  const buy = async (item: SkinItem) => {
    setBusy(true); setError('')
    try {
      await platformApi('/cosmetics/purchase', { skinId: item.id, paymentMethod: 'XU' })
      await Promise.all(['cosmetics-inventory', 'xu-wallet', 'my-xu-ledger'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
      toast(`Đã mua skin ${item.name} bằng ${formatCoins(item.xuPrice)} Xu.`)
      setPending(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không mua được skin bằng Xu.')
    } finally { setBusy(false) }
  }
  return <section aria-labelledby="xu-skins-heading">
    <header className="shop-section-heading"><div><h2 id="xu-skins-heading">Skin mua được bằng Xu</h2><p>Số dư Xu của bạn: <strong>{formatCoins(xuBalance)} Xu</strong> · Xu kiếm từ điểm danh và thắng trận chơi thường</p></div></header>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="skin-products">
      {items.map(item => <article key={item.id} className="skin-product">
        <div className="skin-product-art" style={{ backgroundImage: item.previewImage ? `url("${mediaUrl(item.previewImage)}")` : undefined }} />
        <div className="skin-product-copy">
          <small>{RARITY_LABELS[item.rarity]}</small><strong>{shortItemTitle(item)}</strong>
          <span><Coins size={13} />{formatCoins(item.xuPrice)} Xu{item.price > 0 ? ` · ${formatCoins(item.price)} Vàng` : ''}</span>
        </div>
        {!registered
          ? <Link className="btn secondary" to="/login?next=%2Fshop">Đăng nhập để mua bằng Xu</Link>
          : pending?.id === item.id
            ? <span className="xu-skin-confirm">Trừ <strong>{formatCoins(item.xuPrice)} Xu</strong> · còn lại {formatCoins(Math.max(0, xuBalance - item.xuPrice))} Xu
              <span><Button busy={busy} onClick={() => void buy(item)}>Xác nhận mua</Button><Button variant="secondary" disabled={busy} onClick={() => setPending(null)}>Để sau</Button></span></span>
            : <Button variant="secondary" disabled={busy} onClick={() => { setError(''); setPending(item) }}>Mua bằng Xu</Button>}
        {registered && xuBalance < item.xuPrice && pending?.id !== item.id && <small className="bundle-balance-note">Thiếu {formatCoins(item.xuPrice - xuBalance)} Xu · điểm danh mỗi ngày +1.000 Xu</small>}
      </article>)}
    </div>
  </section>
}

export default function CosmeticsPage() {
  const [params, setParams] = useSearchParams(), account = useAppStore(state => state.account)
  const registered = Boolean(account && !account.isGuest)
  const library = params.get('view') === 'inventory'
  const game: SkinGame = params.get('game') === 'XIANGQI' ? 'XIANGQI' : params.get('game') === 'UNO' ? 'UNO' : 'CHESS'
  const inventory = useInventory()
  const balance = inventory.data?.balance ?? 0
  const bundlesQuery = useApiQuery<{ bundles: SkinBundle[] }>(`cosmetics-bundles-${game}`, `/cosmetics/bundles?game=${game}`, !library)
  const bundles = bundlesQuery.data?.bundles ?? []
  const selectedId = params.get('bundle')
  const selected = bundles.find(bundle => bundle.id === selectedId) ?? bundles[0]
  const preview = useMemo(() => selected
    ? Object.fromEntries(selected.items.map(item => [item.category, item])) as SkinLoadout
    : {}, [selected])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [purchaseRequestId, setPurchaseRequestId] = useState('')

  const quote = useQuery({
    queryKey: ['bundle-quote', selected?.id, account?.id, balance],
    enabled: Boolean(selected && registered),
    queryFn: ({ signal }) => platformApi<BundleQuote>(`/cosmetics/bundles/${selected!.id}/quote`, {}, 'POST', signal)
  })
  const payable = quote.data?.payable ?? selected?.completionPrice ?? selected?.price ?? 0
  const owned = quote.data?.owned ?? selected?.owned ?? false
  const missingCoins = quote.data?.missingCoins ?? Math.max(0, payable - balance)

  const setGame = (value: SkinGame) => setParams(current => {
    const next = new URLSearchParams(current)
    next.set('game', value); next.delete('bundle'); next.delete('category')
    return next
  })
  const selectBundle = (id: string) => setParams(current => {
    const next = new URLSearchParams(current)
    next.set('bundle', id)
    return next
  })
  const refresh = async () => {
    await Promise.all(['cosmetics-inventory', `cosmetics-bundles-${game}`, 'bundle-quote'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
    await queryClient.invalidateQueries({ queryKey: ['cosmetics-appearance'] })
  }
  const openConfirm = () => { setError(''); setPurchaseRequestId(crypto.randomUUID()); setConfirm(true) }
  const purchase = async () => {
    if (!selected) return
    setBusy(true); setError('')
    try {
      const requestId = purchaseRequestId || crypto.randomUUID()
      await platformApi(`/cosmetics/bundles/${selected.id}/purchase`, { requestId })
      await refresh()
      toast(owned ? 'Bạn đã sở hữu bộ này.' : `Đã thêm bộ ${selected.name} vào kho đồ.`)
      setConfirm(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không mua được bộ skin.')
    } finally { setBusy(false) }
  }
  const equipBundle = async () => {
    if (!selected) return
    setBusy(true); setError('')
    try {
      await platformApi(`/cosmetics/bundles/${selected.id}/equip`, {})
      await refresh()
      toast(`Đã trang bị bộ ${selected.name}.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không trang bị được bộ skin.')
    } finally { setBusy(false) }
  }

  return <section className="cosmetics-page">
    <header className="shop-heading"><div><span className="eyebrow">CÁ NHÂN HÓA CUỘC CHƠI</span><h1>{library ? 'Túi đồ của tôi' : 'Cửa hàng skin'}</h1><p>{library ? 'Phối bộ, đổi diện mạo và sẵn sàng vào trận.' : 'Mua nguyên bộ skin cho từng game và trang bị bằng một thao tác.'}</p></div>
      <Link className="shop-wallet" to="/wallet" aria-label={`Ví Vàng, số dư ${balance} Vàng. Mở ví`}><Coins size={21} /><span><small>Số dư của bạn</small><strong>{formatCoins(balance)} <em>Vàng</em></strong></span></Link>
    </header>
    <div className="shop-toolbar"><div className="shop-view-tabs">
      <button className={!library ? 'active' : ''} onClick={() => setParams(current => { const next = new URLSearchParams(current); next.delete('view'); return next })}><ShoppingBag size={16} />Cửa hàng</button>
      <button className={library ? 'active' : ''} onClick={() => setParams(current => { const next = new URLSearchParams(current); next.set('view', 'inventory'); return next })}><Package size={16} />Kho đồ của tôi<span>{inventory.data?.items.length ?? 0}</span></button>
    </div><span className="shop-currency-note"><Coins size={13} />Một ví Vàng dùng chung · một số skin lẻ mua được bằng Xu</span></div>

    {library ? <Inventory /> : <>
      <nav className="shop-categories" aria-label="Chọn game">{GAME_TABS.map(tab => <button key={tab.value} className={game === tab.value ? 'active' : ''} aria-pressed={game === tab.value} onClick={() => setGame(tab.value)}>{tab.label}</button>)}</nav>
      {bundlesQuery.isLoading ? <Loading label="Đang mở cửa hàng…" /> : bundlesQuery.error ? <ErrorState message={bundlesQuery.error.message} retry={() => void bundlesQuery.refetch()} /> : !bundles.length ? <EmptyState title="Chưa có bộ skin được mở bán" description="Hãy quay lại sau để xem bộ sưu tập mới cho game này." /> : <>
        <div className="shop-showcase">
          {game === 'XIANGQI' ? <XiangqiSkinPreview skin={resolveXiangqiSkin(preview)} /> : game === 'UNO' ? (
            <div className="uno-shop-preview" role="img" aria-label={`Xem trước ${selected?.name ?? 'MỘT!'}`}
              style={{ backgroundImage: selected?.previewImage ? `url("${mediaUrl(selected.previewImage)}")` : undefined }} />
          ) : <SkinPreview equipped={preview} />}
          <aside className="skin-detail bundle-detail surface">
            {selected && <>
              <div className="bundle-detail-hero" style={{ backgroundImage: selected.previewImage ? `url("${mediaUrl(selected.previewImage)}")` : undefined }}>
                <span className={`skin-rarity rarity-${selected.rarity.toLowerCase()}`}>{RARITY_LABELS[selected.rarity]}</span>
                <span className="bundle-game-chip">{gameLabel(game)}</span>
                {selected.owned && <span className="bundle-owned-chip"><Check size={12} />Đã sở hữu</span>}
              </div>
              <small className="skin-collection">Bộ {selected.items.length} món</small>
              <h2>{selected.name}</h2><p>{selected.description}</p>
              <div className="bundle-includes"><h3>Bộ này gồm</h3><ul>{selected.items.map(item => {
                const Icon = categoryIcon(item.category)
                return <li key={item.id}><span className="bundle-include-icon"><Icon size={15} /></span><strong className="bundle-include-name">{shortItemTitle(item)}</strong><Check className="bundle-include-check" size={15} /></li>
              })}</ul></div>
              {!owned && <div className="bundle-price-panel">
                <small>{quote.data && quote.data.alreadyOwnedCount > 0 ? `Giá hoàn thiện bộ — đã có ${quote.data.alreadyOwnedCount}/${selected.items.length} phần` : 'Giá trọn bộ'}</small>
                <div className="bundle-price-values">{quote.data && quote.data.alreadyOwnedCount > 0 && <s>{formatCoins(selected.price)}</s>}<Coins size={20} /><strong>{formatCoins(payable)}</strong><em>Vàng</em></div>
                {registered && <small className="bundle-balance-note">Số dư sau khi mua: <strong>{formatCoins(balance - payable)} Vàng</strong>{missingCoins > 0 ? ` · còn thiếu ${formatCoins(missingCoins)} Vàng` : ''}</small>}
              </div>}
              {!registered ? <Link className="btn primary bundle-cta" to="/login?next=%2Fshop">Đăng nhập để mua bộ skin</Link>
                : owned ? (selected.equipped
                  ? <Button variant="secondary" disabled className="bundle-cta"><Check size={16} />Đang trang bị cả bộ</Button>
                  : <Button busy={busy} onClick={() => void equipBundle()} className="bundle-cta">Trang bị cả bộ</Button>)
                  : missingCoins > 0 ? <><Button onClick={openConfirm} className="bundle-cta"><ShoppingBag size={16} />Cần thêm {formatCoins(missingCoins)} Vàng</Button><Link className="btn secondary bundle-cta-secondary" to={`/wallet?returnTo=${encodeURIComponent(`/shop?game=${game}&bundle=${selected.id}`)}`}>Nạp Vàng để mua bộ này</Link></>
                    : <Button busy={busy} onClick={openConfirm} className="bundle-cta"><ShoppingBag size={16} />Mua cả bộ · {formatCoins(payable)} Vàng</Button>}
              <p className="bundle-perks"><Check size={13} />Mua 1 lần · dùng lâu dài · trang bị 1 chạm</p>
            </>}
          </aside>
        </div>
        <header className="shop-section-heading"><div><h2>{game === 'XIANGQI' ? 'Bộ cờ tướng' : game === 'UNO' ? 'Bộ MỘT!' : 'Bộ cờ vua'}</h2><p>{bundles.length} bộ · Chọn để xem trước trên bàn cờ</p></div></header>
        <div className="skin-products">{bundles.map(bundle => <button key={bundle.id} className={`skin-product ${selected?.id === bundle.id ? 'selected' : ''}`} onClick={() => selectBundle(bundle.id)} aria-pressed={selected?.id === bundle.id}>
          <div className="skin-product-art" style={{ backgroundImage: bundle.previewImage ? `url("${mediaUrl(bundle.previewImage)}")` : undefined }}>
            {bundle.owned && <span className="skin-owned"><Check size={12} />{bundle.equipped ? 'Đang dùng' : 'Đã sở hữu'}</span>}
          </div><div className="skin-product-copy"><small>{RARITY_LABELS[bundle.rarity]}</small><strong>{bundle.name}</strong><span><Coins size={13} />{formatCoins(bundle.owned ? 0 : bundle.completionPrice)} Vàng{bundle.ownedCount > 0 && !bundle.owned ? ` · đã có ${bundle.ownedCount}/${bundle.items.length}` : ''}</span></div>
        </button>)}</div>
      </>}
      <XuSkinShopSection game={game} />
    </>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <Modal open={confirm} onClose={() => !busy && setConfirm(false)} title="Xác nhận mua bộ skin" description="Bạn sẽ nhận đủ mọi thành phần của bộ vào kho đồ.">
      {selected && <div className="purchase-confirm"><h3>{selected.name}</h3>
        <p>Giá niêm yết <strong>{formatCoins(selected.price)} Vàng</strong></p>
        {quote.data && quote.data.alreadyOwnedCount > 0 && <p>Giảm do đã sở hữu {quote.data.alreadyOwnedCount} phần <strong>-{formatCoins(quote.data.discount)} Vàng</strong></p>}
        <p>Giá phải trả <strong>{formatCoins(payable)} Vàng</strong></p>
        <p>Số dư sau khi mua <strong>{formatCoins(balance - payable)} Vàng</strong></p>
        <div className="modal-actions"><Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>Để sau</Button>
          {missingCoins > 0 ? <Link className="btn primary" to={`/wallet?returnTo=${encodeURIComponent(`/shop?game=${game}&bundle=${selected.id}`)}`}>Nạp Vàng (còn thiếu {formatCoins(missingCoins)})</Link> : <Button busy={busy} onClick={() => void purchase()}>Xác nhận mua</Button>}
        </div></div>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </Modal>
  </section>
}
