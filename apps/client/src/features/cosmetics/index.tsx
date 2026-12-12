import { Coins, Crown, Frame, Grid2X2, Package, ShoppingBag, Sparkles, Volume2, Check, ArrowUpRight, CircleDot } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { SkinCatalog, SkinCategory, SkinItem, SkinLoadout, WalletEntry } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAppStore } from '../../stores/app.store'
import { platformApi } from '../../services/api'
import { queryClient } from '../../lib/query-client'
import { toast } from '../../stores/feedback.store'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Loading, ErrorState, EmptyState } from '../../components/feedback/Feedback'
import { CATEGORY_LABELS, RARITY_LABELS, CATEGORIES, formatCoins } from './constants'
import { useInventory } from './hooks/useCosmetics'
import { SkinPreview } from './components/SkinPreview'
import { isXiangqiCategory, resolveXiangqiSkin, XiangqiSkinPreview } from '../xiangqi-skins'
import { mediaUrl } from '../../utils/media'
import { ChessPiece } from '../../games/chess/components/ChessPiece'
import { Inventory } from './components/Inventory'

const GROUPS = [
  { label: 'Bàn cờ', icon: Grid2X2, categories: ['BOARD'] }, { label: 'Quân cờ', icon: Crown, categories: ['PIECES'] },
  { label: 'Hiệu ứng', icon: Sparkles, categories: ['MOVE_EFFECT', 'CAPTURE_EFFECT', 'SOUND'] },
  { label: 'Khung', icon: Frame, categories: ['BOARD_FRAME', 'PLAYER_FRAME'] },
  { label: 'Cờ tướng', icon: CircleDot, categories: ['XQ_BOARD', 'XQ_PIECES', 'XQ_MOVE_EFFECT', 'XQ_CAPTURE_EFFECT', 'XQ_SOUND', 'XQ_BOARD_FRAME', 'XQ_PLAYER_FRAME'] }
]
export default function CosmeticsPage() {
  const [params, setParams] = useSearchParams(), account = useAppStore(state => state.account)
  const category = CATEGORIES.includes(params.get('category') as SkinCategory) ? params.get('category') as SkinCategory : 'BOARD'
  const library = params.get('view') === 'inventory'
  const catalog = useApiQuery<SkinCatalog>('cosmetics-catalog', '/cosmetics/catalog?pageSize=100', !library)
  const inventory = useInventory(), [selectedId, setSelectedId] = useState(''), [confirm, setConfirm] = useState<SkinItem | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [ledgerOpen, setLedgerOpen] = useState(false)
  const ledger = useApiQuery<{ items: WalletEntry[] }>('my-wallet-ledger', '/cosmetics/wallet?pageSize=20', ledgerOpen && Boolean(account && !account.isGuest))
  const all = library ? inventory.data?.items.map(entry => entry.skin) ?? [] : catalog.data?.items ?? []
  const items = all.filter(item => item.category === category)
  const selected = items.find(item => item.id === selectedId) ?? items[0]
  const baseCollection = selected?.collection || (isXiangqiCategory(category) ? 'Thủy Mặc Cờ Tướng' : 'Sakura Dạ Nguyệt')
  const sample = useMemo(() => Object.fromEntries((catalog.data?.items ?? []).filter(item => item.collection === baseCollection).map(item => [item.category, item])) as SkinLoadout, [catalog.data, baseCollection])
  const preview = selected ? { ...sample, [selected.category]: selected } : sample
  const owned = new Set(inventory.data?.items.map(entry => entry.skin.id) ?? [])
  const group = GROUPS.find(entry => entry.categories.includes(category))!
  const balance = inventory.data?.balance ?? 0
  const change = (key: string, value: string) => { setSelectedId(''); setParams(current => { const next = new URLSearchParams(current); next.set(key, value); if (key === 'view') next.delete('category'); return next }) }
  const refresh = async () => {
    await Promise.all(['cosmetics-inventory', 'cosmetics-appearance', 'my-wallet-ledger'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
  }
  const equip = async (item: SkinItem, remove = false) => {
    setBusy(true); setError('')
    try {
      await platformApi('/cosmetics/equipped', { category: item.category, skinId: remove ? null : item.id }, 'PUT')
      await refresh(); toast(remove ? 'Đã trở về giao diện mặc định.' : 'Đã trang bị ' + item.name + '.')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không trang bị được skin.') }
    finally { setBusy(false) }
  }
  const purchase = async () => {
    if (!confirm) return
    setBusy(true); setError('')
    try {
      await platformApi('/cosmetics/purchase', { skinId: confirm.id })
      await refresh(); toast('Đã thêm ' + confirm.name + ' vào kho đồ.'); setConfirm(null)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không mua được skin.') }
    finally { setBusy(false) }
  }
  return <section className="cosmetics-page">
    <header className="shop-heading"><div><span className="eyebrow">CÁ NHÂN HÓA CUỘC CHƠI</span><h1>{library ? 'Túi đồ của tôi' : 'Cửa hàng skin'}</h1><p>{library ? 'Phối bộ, đổi diện mạo và sẵn sàng vào trận.' : 'Chọn bàn cờ, quân cờ và hiệu ứng mang dấu ấn của bạn.'}</p></div>
      <button className="shop-wallet" onClick={() => setLedgerOpen(true)} disabled={!account || account.isGuest}><Coins size={21} /><span><small>Số dư của bạn</small><strong>{formatCoins(balance)} <em>xu</em></strong></span><ArrowUpRight size={16} /></button>
    </header>
    <div className="shop-toolbar"><div className="shop-view-tabs">
      <button className={!library ? 'active' : ''} onClick={() => change('view', 'store')}><ShoppingBag size={16} />Cửa hàng</button>
      <button className={library ? 'active' : ''} onClick={() => change('view', 'inventory')}><Package size={16} />Kho đồ của tôi<span>{inventory.data?.items.length ?? 0}</span></button>
    </div><span className="shop-currency-note"><Coins size={13} />Sử dụng xu trong game</span></div>
    {library ? <Inventory /> : <><nav className="shop-categories" aria-label="Loại skin">{GROUPS.map(entry => <button key={entry.label} className={group.label === entry.label ? 'active' : ''} onClick={() => change('category', entry.categories[0])}><entry.icon size={19} />{entry.label}</button>)}</nav>
    {group.categories.length > 1 && <div className="shop-subcategories">{group.categories.map(key => <button key={key} className={category === key ? 'active' : ''} onClick={() => change('category', key)}>{CATEGORY_LABELS[key as SkinCategory]}</button>)}</div>}
    {(catalog.isLoading || library && inventory.isLoading) ? <Loading label="Đang mở bộ sưu tập…" /> : catalog.error ? <ErrorState message={catalog.error.message} retry={() => void catalog.refetch()} /> : <>
      <div className="shop-showcase">{selected && isXiangqiCategory(selected.category) ? <XiangqiSkinPreview skin={resolveXiangqiSkin(preview)} /> : <SkinPreview equipped={preview} />}<aside className="skin-detail surface">
        <span className={`skin-rarity rarity-${selected?.rarity.toLowerCase() ?? 'epic'}`}>{selected ? RARITY_LABELS[selected.rarity] : 'Bộ sưu tập'}</span>
        <small className="skin-collection">{selected?.collection ?? (isXiangqiCategory(category) ? 'Thủy Mặc Cờ Tướng' : 'Sakura Dạ Nguyệt')}</small>
        <h2>{selected?.name ?? 'Sakura Dạ Nguyệt'}</h2><p>{selected?.description ?? 'Bộ sưu tập lấy cảm hứng từ đêm trăng và hoa anh đào.'}</p>
        {selected && <><span className="skin-category-label">{CATEGORY_LABELS[selected.category]}</span><div className="skin-detail-price"><Coins size={22} /><strong>{formatCoins(selected.price)}</strong><span>xu</span></div>
          {!account || account.isGuest ? <Link className="btn primary" to="/login?next=%2Fshop">Đăng nhập để mua skin</Link>
            : inventory.data?.equipped[selected.category]?.id === selected.id ? <><Button variant="secondary" disabled><Check size={16} />Đang trang bị</Button><button className="text-link" disabled={busy} onClick={() => void equip(selected, true)}>Dùng giao diện mặc định</button></>
              : owned.has(selected.id) ? <Button busy={busy} onClick={() => void equip(selected)}>Trang bị ngay</Button>
                : <Button busy={busy} disabled={balance < selected.price} onClick={() => { setError(''); setConfirm(selected) }}><ShoppingBag size={16} />{balance < selected.price ? `Cần thêm ${formatCoins(selected.price - balance)} xu` : `Mua với ${formatCoins(selected.price)} xu`}</Button>}
          <small className="skin-purchase-note">Mua một lần, sử dụng lâu dài trên tài khoản. Skin chỉ thay đổi giao diện.</small></>}
      </aside></div>
      <header className="shop-section-heading"><div><h2>{library ? 'Bộ sưu tập của bạn' : CATEGORY_LABELS[category]}</h2><p>{items.length} vật phẩm · Chọn để xem trước trên bàn cờ</p></div>{library && <Link to="/shop">Khám phá cửa hàng →</Link>}</header>
      {!items.length ? <EmptyState title={library ? 'Chưa sở hữu skin loại này' : 'Chưa có skin được mở bán'} description={library ? 'Mua skin trong cửa hàng để thêm vào kho đồ.' : 'Hãy quay lại sau để xem bộ sưu tập mới.'} /> : <div className="skin-products">{items.map(item => <button key={item.id} className={`skin-product ${selected?.id === item.id ? 'selected' : ''}`} onClick={() => setSelectedId(item.id)}>
        <div className="skin-product-art" style={{ backgroundImage: item.previewImage ? `url("${mediaUrl(item.previewImage)}")` : undefined }}>
          {item.category.includes('FRAME') && item.theme.frameImage ? <img className="skin-product-frame" src={mediaUrl(item.theme.frameImage)} alt="" /> : item.category === 'PIECES' ? <span className="skin-product-piece"><ChessPiece piece="N" /></span> : item.category === 'XQ_PIECES' ? <img className="skin-product-piece xq-product-piece" src={mediaUrl(item.theme.pieces?.red?.K ?? item.theme.pieces?.black?.K ?? '')} alt="" /> : item.category === 'XQ_BOARD' ? <img className="skin-product-board" src={mediaUrl(item.theme.gridImage ?? item.theme.boardImage ?? item.previewImage ?? '')} alt="" /> : item.category === 'SOUND' || item.category === 'XQ_SOUND' ? <Volume2 size={42} /> : item.category.includes('EFFECT') ? <Sparkles size={40} /> : <span className="skin-product-checker" />}
          {owned.has(item.id) && <span className="skin-owned"><Check size={12} />{inventory.data?.equipped[item.category]?.id === item.id ? 'Đang dùng' : 'Đã sở hữu'}</span>}
        </div><div className="skin-product-copy"><small>{RARITY_LABELS[item.rarity]}</small><strong>{item.name}</strong><span><Coins size={13} />{formatCoins(item.price)} xu</span></div>
      </button>)}</div>}
    </>}</>}
    {error && !confirm && <p className="field-error" role="alert">{error}</p>}
    <Modal open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} title="Xác nhận mua skin" description="Vật phẩm sẽ được thêm vào kho đồ của tài khoản.">
      {confirm && <div className="purchase-confirm"><h3>{confirm.name}</h3><p>Giá mua <strong>{formatCoins(confirm.price)} xu</strong></p><p>Số dư sau khi mua <strong>{formatCoins(balance - confirm.price)} xu</strong></p><div className="modal-actions"><Button variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>Để sau</Button><Button busy={busy} disabled={balance < confirm.price} onClick={() => void purchase()}>Xác nhận mua</Button></div></div>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </Modal>
    <Modal open={ledgerOpen} onClose={() => setLedgerOpen(false)} title="Lịch sử xu" description="Xu dùng để mua vật phẩm trong game.">
      {ledger.isLoading ? <Loading /> : ledger.error ? <ErrorState message={ledger.error.message} /> : ledger.data?.items.length ? <div className="wallet-history">{ledger.data.items.map(entry => <article key={entry.id}><div><strong>{entry.reason}</strong><small>{new Date(entry.createdAt).toLocaleString('vi-VN')}</small></div><span className={entry.amount >= 0 ? 'positive' : ''}>{entry.amount > 0 ? '+' : ''}{formatCoins(entry.amount)} xu</span></article>)}</div> : <EmptyState title="Chưa có giao dịch xu" />}
    </Modal>
  </section>
}
