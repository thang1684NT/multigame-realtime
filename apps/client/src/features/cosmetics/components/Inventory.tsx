import { Check, CheckCheck, ChevronRight, Eye, Grid2X2, Package, RotateCcw, Search, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import type { SkinCategory, SkinInventory, SkinItem, SkinLoadout } from '@multigame/contracts/cosmetics'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { platformApi } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import { CATEGORIES, CATEGORY_LABELS, RARITY_LABELS } from '../constants'
import { gameOfSkinCategory, useInventory } from '../hooks/useCosmetics'
import { UnoSkinPreview } from './UnoSkinPreview'
import { SkinArtwork } from './SkinArtwork'
import { SkinPreview } from './SkinPreview'
import { resolveXiangqiSkin, XiangqiSkinPreview } from '../../xiangqi-skins'

type EquipChange = { category: SkinCategory; skinId: string | null }
export function Inventory() {
  const account = useAppStore(state => state.account), inventory = useInventory(), client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const category = CATEGORIES.includes(params.get('category') as SkinCategory) ? params.get('category') as SkinCategory : 'all'
  const game = params.get('game')
  const gameFilter = game === 'XIANGQI' || game === 'CHESS' || game === 'UNO' ? game : 'all'
  const setGameFilter = (value: string) => setParams(current => {
    const next = new URLSearchParams(current)
    next.delete('category')
    if (value === 'all') next.delete('game'); else next.set('game', value)
    return next
  })
  const equipBundleNow = async (bundleId: string, name: string) => {
    if (saving.current) return
    saving.current = true; setPending('bundle:' + bundleId); setError('')
    try {
      await platformApi(`/cosmetics/bundles/${bundleId}/equip`, {})
      await Promise.all(['cosmetics-inventory', 'cosmetics-appearance'].map(key => client.invalidateQueries({ queryKey: [key] })))
      toast('Đã trang bị bộ ' + name + '.')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không trang bị được bộ skin.') }
    finally { saving.current = false; setPending('') }
  }
  const [search, setSearch] = useState(''), [collection, setCollection] = useState(''), [onlyEquipped, setOnlyEquipped] = useState(false)
  const [pending, setPending] = useState(''), [error, setError] = useState('')
  const saving = useRef(false)
  const [preview, setPreview] = useState<{ title: string; items: SkinItem[] } | null>(null)
  const equipped = inventory.data?.equipped ?? {}
  const items = useMemo(() => (inventory.data?.items ?? []).map(entry => entry.skin)
    .filter(item => gameFilter === 'all' || gameOfSkinCategory(item.category) === gameFilter), [inventory.data?.items, gameFilter])
  const bundles = (inventory.data?.bundles ?? []).filter(bundle => gameFilter === 'all' || bundle.game === gameFilter)
  const slots = CATEGORIES.filter(key => gameFilter === 'all' || gameOfSkinCategory(key) === gameFilter)
  const activeSlots = slots.filter(key => equipped[key])
  const collections = useMemo(() => [...new Set(items.map(item => item.collection).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')), [items])
  const isEquipped = (item: SkinItem) => equipped[item.category]?.id === item.id
  // Keep the currently equipped variant when a collection contains more than one item for a slot.
  const collectionItems = (name: string) => CATEGORIES.flatMap(key => {
    const choices = items.filter(item => item.collection === name && item.category === key)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id))
    const item = choices.find(isEquipped) ?? choices[0]
    return item ? [item] : []
  })
  const visible = items.filter(item => (category === 'all' || item.category === category)
    && (!collection || item.collection === collection) && (!onlyEquipped || isEquipped(item))
    && `${item.name} ${item.collection} ${CATEGORY_LABELS[item.category]}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')))
  const chooseCategory = (value: string) => setParams(current => {
    const next = new URLSearchParams(current)
    next.delete('category')
    if (value !== 'all') next.set('category', value)
    return next
  })
  const clearFilters = () => { chooseCategory('all'); setSearch(''); setCollection(''); setOnlyEquipped(false) }
  const apply = async (changes: EquipChange[], key: string, message: string) => {
    if (saving.current) return
    saving.current = true; setPending(key); setError('')
    try {
      const loadout = await platformApi<SkinLoadout>('/cosmetics/loadout', { items: changes }, 'PUT')
      client.setQueriesData<SkinInventory>({ queryKey: ['cosmetics-inventory', account?.id] }, data => data ? { ...data, equipped: loadout } : data)
      await Promise.all(['cosmetics-inventory', 'cosmetics-appearance'].map(key => client.invalidateQueries({ queryKey: [key] })))
      toast(message)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không lưu được trang bị. Vui lòng thử lại.') }
    finally { saving.current = false; setPending('') }
  }
  const equipItems = (list: SkinItem[], key: string, message: string) => void apply(list.map(item => ({ category: item.category, skinId: item.id })), key, message)
  const remove = (item: SkinItem) => void apply([{ category: item.category, skinId: null }], item.id, 'Đã dùng mặc định cho ' + CATEGORY_LABELS[item.category].toLowerCase() + '.')

  if (!account || account.isGuest) return <div className="inventory-signin surface"><Package size={32} /><h2>Túi đồ của bạn</h2><p>Đăng nhập để xem và trang bị những skin đã sở hữu.</p><Link className="btn primary" to="/login?next=%2Fshop%3Fview%3Dinventory">Đăng nhập</Link></div>
  if (inventory.isLoading || !inventory.data && !inventory.error) return <Loading label="Đang mở túi đồ…" />
  if (inventory.error) return <ErrorState message={inventory.error.message} retry={() => void inventory.refetch()} />
  const previewLoadout = { ...equipped, ...Object.fromEntries((preview?.items ?? []).map(item => [item.category, item])) }
  const previewGame = preview?.items.length ? gameOfSkinCategory(preview.items[0].category) : gameFilter
  return <div className="inventory-workspace">
    {error && <p className="field-error inventory-error" role="alert">{error}</p>}
    <section className="inventory-loadout" aria-labelledby="inventory-equipped-heading">
      <header className="inventory-section-heading"><div><span className="eyebrow">DIỆN MẠO HIỆN TẠI</span><h2 id="inventory-equipped-heading">Đang trang bị <span>{activeSlots.length}/{slots.length}</span></h2></div><div className="inventory-heading-actions">
        <Button variant="secondary" onClick={() => setPreview({ title: 'Diện mạo đang trang bị', items: [] })}><Eye size={15} />{gameFilter === 'UNO' ? 'Xem trên bàn MỘT!' : 'Xem trên bàn cờ'}</Button>
        <Button variant="ghost" disabled={Boolean(pending) || !activeSlots.length} busy={pending === 'reset'} onClick={() => void apply(slots.map(category => ({ category, skinId: null })), 'reset', 'Đã trở về giao diện mặc định.')}><RotateCcw size={14} />Về mặc định</Button>
      </div></header>
      <div className="inventory-slots">{slots.map(key => {
        const item = equipped[key]
        return <button type="button" key={key} className={`inventory-slot ${item ? 'filled' : ''} ${category === key ? 'selected' : ''}`} onClick={() => { chooseCategory(key); setCollection(''); setSearch(''); setOnlyEquipped(false) }} aria-label={`Đổi ${CATEGORY_LABELS[key]}: ${item?.name ?? 'Mặc định'}`}>
          {item ? <SkinArtwork item={item} /> : <span className="inventory-slot-default"><Grid2X2 size={22} /></span>}
          <span><small>{CATEGORY_LABELS[key]}</small><strong>{item?.name ?? 'Mặc định'}</strong></span><ChevronRight size={13} />
        </button>
      })}</div>
      <p className="inventory-local-note">Diện mạo chỉ hiển thị trên màn hình của bạn.</p>
    </section>

    <div className="inventory-game-tabs" role="group" aria-label="Lọc kho đồ theo game">
      {([['all', 'Tất cả'], ['CHESS', 'Cờ vua'], ['XIANGQI', 'Cờ tướng'], ['UNO', 'MỘT!']] as const).map(([value, label]) => <button type="button" key={value} className={gameFilter === value ? 'active' : ''} aria-pressed={gameFilter === value} onClick={() => { setCollection(''); setGameFilter(value) }}>{label}</button>)}
    </div>
    {!!bundles.length && <section className="inventory-collections" aria-labelledby="inventory-bundles-heading">
      <header className="inventory-section-heading"><div><h2 id="inventory-bundles-heading">Bộ skin của bạn</h2><p>Trang bị độc lập cho từng game.</p></div></header>
      <div className="inventory-collection-list">{bundles.map(bundle => <article key={bundle.id} className="inventory-collection">
        <div className="inventory-collection-symbol"><Package size={24} /></div><div className="inventory-collection-copy"><h3>{bundle.name}</h3><p>{bundle.game === 'XIANGQI' ? 'Cờ tướng' : bundle.game === 'UNO' ? 'MỘT!' : 'Cờ vua'} · {bundle.ownedCount}/{bundle.items.length} thành phần{bundle.owned ? '' : ' · chưa đủ bộ'}</p><span>{bundle.items.slice(0, 3).map(item => CATEGORY_LABELS[item.category]).join(' · ')}{bundle.items.length > 3 ? '…' : ''}</span></div>
        <div className="inventory-collection-actions">{bundle.owned
          ? <Button disabled={Boolean(pending) || bundle.equipped} busy={pending === 'bundle:' + bundle.id} onClick={() => void equipBundleNow(bundle.id, bundle.name)}><CheckCheck size={15} />{bundle.equipped ? 'Đang dùng' : 'Trang bị cả bộ'}</Button>
          : <Link className="btn secondary" to={`/shop?game=${bundle.game}&bundle=${bundle.id}`}>Hoàn thiện bộ</Link>}</div>
      </article>)}</div>
    </section>}

    {!!collections.length && <section className="inventory-collections" aria-labelledby="inventory-collections-heading">
      <header className="inventory-section-heading"><div><h2 id="inventory-collections-heading">Phối nhanh theo bộ</h2><p>Trang bị cùng lúc các món bạn sở hữu trong bộ.</p></div></header>
      <div className="inventory-collection-list">{collections.map(name => {
        const list = collectionItems(name), done = list.every(isEquipped)
        return <article key={name} className="inventory-collection">
          <div className="inventory-collection-symbol"><Package size={24} /></div><div className="inventory-collection-copy"><h3>{name}</h3><p>{list.length} vị trí · {done ? 'Đang dùng cả bộ' : `${list.filter(isEquipped).length} đang dùng`}</p><span>{list.slice(0, 3).map(item => CATEGORY_LABELS[item.category]).join(' · ')}{list.length > 3 ? '…' : ''}</span></div>
          <div className="inventory-collection-actions"><Button disabled={Boolean(pending) || done} busy={pending === 'collection:' + name} onClick={() => equipItems(list, 'collection:' + name, 'Đã trang bị bộ ' + name + '.')}><CheckCheck size={15} />{done ? 'Đang dùng' : 'Trang bị cả bộ'}</Button><button type="button" className="text-link" onClick={() => setPreview({ title: name, items: list })}>Xem trước</button></div>
        </article>
      })}</div>
    </section>}

    <section className="inventory-library" aria-labelledby="inventory-library-heading">
      <header className="inventory-section-heading"><div><h2 id="inventory-library-heading">Vật phẩm của bạn <span>{items.length}</span></h2><p>Trang bị ngay trên từng thẻ, không cần mở chi tiết.</p></div><Link to="/shop" className="inventory-shop-link">Khám phá cửa hàng <ChevronRight size={15} /></Link></header>
      <div className="inventory-filters"><label className="inventory-search"><Search size={17} /><input aria-label="Tìm trong túi đồ" placeholder="Tìm tên skin, bộ sưu tập…" value={search} onChange={event => setSearch(event.target.value)} />{search && <button type="button" aria-label="Xóa tìm kiếm" onClick={() => setSearch('')}><X size={14} /></button>}</label>
        <select aria-label="Bộ sưu tập" value={collection} onChange={event => setCollection(event.target.value)}><option value="">Tất cả bộ sưu tập</option>{collections.map(name => <option key={name}>{name}</option>)}</select>
        <button type="button" className={`inventory-equipped-filter ${onlyEquipped ? 'active' : ''}`} aria-pressed={onlyEquipped} onClick={() => setOnlyEquipped(!onlyEquipped)}><Check size={15} />Đang dùng</button>
      </div>
      <nav className="inventory-categories" aria-label="Lọc túi đồ">{(['all', ...slots] as const).map(key => <button type="button" key={key} aria-pressed={category === key} className={category === key ? 'active' : ''} onClick={() => chooseCategory(key)}>{key === 'all' ? 'Tất cả' : CATEGORY_LABELS[key]}<span>{key === 'all' ? items.length : items.filter(item => item.category === key).length}</span></button>)}</nav>
      {!items.length ? <div className="inventory-empty"><EmptyState title="Túi đồ đang trống" description="Skin mua hoặc được tặng sẽ xuất hiện ở đây." /><Link className="btn primary" to="/shop">Khám phá cửa hàng</Link></div>
        : !visible.length ? <div className="inventory-empty"><EmptyState title="Không có vật phẩm phù hợp" description="Thử một loại khác hoặc bỏ bớt bộ lọc." /><Button variant="secondary" onClick={clearFilters}>Xóa bộ lọc</Button></div>
          : <><p className="inventory-result-count" role="status">{visible.length} vật phẩm</p><div className="inventory-grid">{visible.map(item => {
            const active = isEquipped(item)
            return <article className={`inventory-item ${active ? 'equipped' : ''}`} key={item.id} aria-label={item.name}>
              <button type="button" className="inventory-item-preview" aria-label={`Xem trước ${item.name}`} onClick={() => setPreview({ title: item.name, items: [item] })}><SkinArtwork item={item} /><span className="inventory-preview-label"><Eye size={13} />Xem trước</span></button>
              {active && <span className="inventory-active-badge"><Check size={12} />Đang dùng</span>}
              <div className="inventory-item-copy"><div><small>{CATEGORY_LABELS[item.category]}</small><span className={`rarity-${item.rarity.toLowerCase()}`}>{RARITY_LABELS[item.rarity]}</span></div><h3>{item.name}</h3><p>{item.collection || 'Skin cá nhân'}</p></div>
              <div className="inventory-item-actions"><Button variant={active ? 'secondary' : 'primary'} disabled={Boolean(pending)} busy={pending === item.id} onClick={() => active ? remove(item) : equipItems([item], item.id, 'Đã trang bị ' + item.name + '.')}>{active ? <><RotateCcw size={14} />Tháo</> : 'Trang bị'}</Button><button type="button" className="icon-button" aria-label={`Xem trước ${item.name} trên bàn cờ`} onClick={() => setPreview({ title: item.name, items: [item] })}><Eye size={17} /></button></div>
            </article>
          })}</div></>}
    </section>
    <Modal open={Boolean(preview)} wide onClose={() => setPreview(null)} title={preview?.title ?? 'Xem trước'} description={preview?.items.length ? 'Phối thử cùng các món đang dùng. Trang bị để lưu diện mạo này.' : 'Diện mạo thực tế với những skin bạn đang trang bị.'}>
      {preview && <>{previewGame === 'UNO' ? <UnoSkinPreview equipped={previewLoadout} /> : previewGame === 'XIANGQI' ? <XiangqiSkinPreview skin={resolveXiangqiSkin(previewLoadout)} /> : <SkinPreview equipped={previewLoadout} />}<div className="modal-actions"><Button variant="secondary" onClick={() => setPreview(null)}>Đóng</Button>{preview.items.length > 0 && <Button busy={pending === 'preview'} disabled={Boolean(pending) || preview.items.every(isEquipped)} onClick={() => equipItems(preview.items, 'preview', 'Đã lưu diện mạo mới.')}>{preview.items.every(isEquipped) ? <><Check size={15} />Đang trang bị</> : preview.items.length > 1 ? 'Trang bị cả bộ' : 'Trang bị'}</Button>}</div>{error && <p className="field-error" role="alert">{error}</p>}</>}
    </Modal>
  </div>
}
