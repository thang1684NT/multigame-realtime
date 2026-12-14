import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Coins, Gift, Package, Search, Wallet } from 'lucide-react'
import type { AdminPage, AdminUser, AdminUserDetail } from '@multigame/contracts/admin'
import type { SkinCatalog, SkinItem } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { queryClient } from '../../../lib/query-client'
import { toast } from '../../../stores/feedback.store'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import { CATEGORY_LABELS, formatCoins } from '../../cosmetics/constants'
import { AdminHeading, ExportButton, Pagination, dateTime } from './AdminShared'
import { walletKindLabel } from '../labels'
type Entry = {
  id: string
  accountId: string
  account: { displayName: string; username: string | null }
  amount: number
  balanceAfter: number
  kind: string
  reason: string
  createdAt: string
}
type Summary = {
  balance: number
  wallets: number
  spentCoins: number
  purchases: number
  gifts: number
  collections: { name: string; count: number }[]
}
type Preview = {
  user: { id: string; displayName: string }
  items: { skin: SkinItem; owned: boolean }[]
  added: number
  skipped: number
}
export default function AdminWallets() {
  const [params, setParams] = useSearchParams(),
    accountId = params.get('accountId') || '',
    page = Number(params.get('page') || 1),
    action = useAction()
  const [search, setSearch] = useState(''),
    [debounced, setDebounced] = useState(''),
    [mode, setMode] = useState<'coins' | 'xu' | 'skin' | 'collection' | null>(null),
    [requestId, setRequestId] = useState(''),
    [preview, setPreview] = useState<Preview | null>(null),
    [reason, setReason] = useState(''),
    [selected, setSelected] = useState<string[]>([]),
    [collection, setCollection] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300)
    return () => clearTimeout(t)
  }, [search])
  const users = useApiQuery<AdminPage<AdminUser>>(
    'admin-wallet-users',
    '/admin/users?kind=registered&pageSize=8&q=' + encodeURIComponent(debounced),
    Boolean(debounced)
  )
  const user = useApiQuery<AdminUserDetail>(
      'admin-wallet-user',
      '/admin/users/' + accountId,
      Boolean(accountId)
    ),
    summary = useApiQuery<Summary>('admin-wallet-summary', '/admin/wallets/summary')
  const xuWallet = useApiQuery<{ balance: number; held: number }>('admin-wallet-xu', '/admin/users/' + accountId + '/xu', Boolean(accountId))
  const xuStats = useApiQuery<{ totalWagered: number; totalWon: number; wins: number; losses: number }>('admin-wallet-xu-stats', '/admin/users/' + accountId + '/xu/stats', Boolean(accountId))
  const ledger = useApiQuery<AdminPage<Entry>>(
    'admin-wallet-ledger',
    '/admin/wallets/transactions?' +
      new URLSearchParams({ ...Object.fromEntries(params), pageSize: '20' })
  )
  const catalog = useApiQuery<SkinCatalog>(
    'admin-wallet-gift-catalog',
    '/admin/skins?pageSize=100',
    mode === 'skin'
  )
  const start = (m: typeof mode) => {
    setMode(m)
    setRequestId(crypto.randomUUID())
    setPreview(null)
    setReason('')
    setSelected([])
    setCollection('')
    action.setError('')
  }
  const refresh = async () => {
    await queryClient.invalidateQueries({
      predicate: (q) =>
        String(q.queryKey[0]).startsWith('admin') || String(q.queryKey[0]).startsWith('cosmetics')
    })
  }
  return (
    <>
      <AdminHeading
        title="Ví & quà tặng"
        description="Quản lý số dư Vàng, lịch sử giao dịch và cấp vật phẩm cho người dùng."
        action={<ExportButton kind="wallet" params={params} />}
      />
      <div className="admin-kpi-grid compact">
        {[
          { name: 'Tổng xu trong ví người dùng', value: summary.data?.balance, icon: Coins },
          { name: 'Ví có phát sinh giao dịch', value: summary.data?.wallets, icon: Wallet },
          { name: 'Lượt mua skin', value: summary.data?.purchases, icon: Package },
          { name: 'Lượt tặng skin', value: summary.data?.gifts, icon: Gift }
        ].map((c) => (
          <div className="admin-kpi" key={c.name}>
            <div>
              <span>{c.name}</span>
              <c.icon size={18} />
            </div>
            <strong>{c.value?.toLocaleString('vi-VN') ?? '—'}</strong>
          </div>
        ))}
      </div>
      <section className="surface admin-section admin-wallet-recipient">
        <div>
          <h2>Chọn người nhận</h2>
          <p className="hint">
            Tìm tài khoản để cấp Vàng hoặc tặng skin. Mọi thao tác đều được ghi nhật ký.
          </p>
        </div>
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm người nhận"
            placeholder="Nhập tên, username hoặc email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {search && (
          <div className="admin-recipient-results">
            {users.isFetching ? (
              <Loading label="Đang tìm người dùng…" />
            ) : users.error ? (
              <ErrorState message={users.error.message} retry={() => void users.refetch()} />
            ) : users.data?.items.length ? (
              users.data.items.map((u) => (
                <button
                  key={u.id}
                  onClick={() => {
                    setParams((p) => {
                      p.set('accountId', u.id)
                      p.delete('page')
                      return p
                    })
                    setSearch('')
                  }}
                >
                  <strong>{u.displayName}</strong>
                  <small>@{u.username}</small>
                  <span>{formatCoins(u.balance)} Vàng</span>
                </button>
              ))
            ) : (
              <p className="hint">Không tìm thấy tài khoản phù hợp.</p>
            )}
          </div>
        )}
        {accountId &&
          (user.isLoading ? (
            <Loading />
          ) : user.error ? (
            <ErrorState message={user.error.message} retry={() => void user.refetch()} />
          ) : (
            user.data && (
              <div className="admin-selected-recipient">
                <div>
                  <Link to={'/admin/users/' + accountId}>
                    <strong>{user.data.user.displayName}</strong>
                  </Link>
                  <small>
                    @{user.data.user.username} · {user.data.user.ownedSkins} skin đã sở hữu
                  </small>
                </div>
                <strong>
                  {formatCoins(user.data.user.balance)} <small>Vàng</small>
                </strong>
                <div className="admin-inline-actions">
                  <Button onClick={() => start('coins')}>
                    <Coins size={15} />
                    Cấp / điều chỉnh Vàng
                  </Button>
                  <Button variant="secondary" onClick={() => start('xu')}>
                    <Coins size={15} />
                    Cấp / điều chỉnh Xu ({formatCoins(xuWallet.data?.balance ?? 0)})
                  </Button>
                  <Button variant="secondary" onClick={() => start('skin')}>
                    <Gift size={15} />
                    Tặng skin
                  </Button>
                  <Button variant="secondary" onClick={() => start('collection')}>
                    <Package size={15} />
                    Tặng cả bộ
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setParams((p) => {
                        p.delete('accountId')
                        p.delete('page')
                        return p
                      })
                    }
                  >
                    Bỏ chọn
                  </Button>
                </div>
              </div>
            )
          ))}
      </section>
      <section className="surface admin-table-panel">
        <div className="admin-section-heading padded">
          <h2>Lịch sử giao dịch {accountId ? 'của người nhận' : 'toàn hệ thống'}</h2>
          <select
            aria-label="Loại giao dịch"
            value={params.get('kind') || ''}
            onChange={(e) =>
              setParams((p) => {
                if (e.target.value) p.set('kind', e.target.value)
                else p.delete('kind')
                p.delete('page')
                return p
              })
            }
          >
            <option value="">Tất cả giao dịch</option>
            <option value="PURCHASE">Mua skin</option>
            <option value="ADMIN_ADJUSTMENT">Điều chỉnh Vàng</option>
            <option value="SKIN_GIFT">Tặng skin</option>
          </select>
        </div>
        {ledger.isLoading ? (
          <Loading />
        ) : ledger.error ? (
          <ErrorState message={ledger.error.message} retry={() => void ledger.refetch()} />
        ) : !ledger.data?.items.length ? (
          <EmptyState title="Chưa có giao dịch" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Người dùng</th>
                  <th>Loại giao dịch</th>
                  <th>Biến động Vàng</th>
                  <th>Số dư sau</th>
                  <th>Lý do</th>
                  <th>Thời gian</th>
                </tr>
              </thead>
              <tbody>
                {ledger.data.items.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link to={'/admin/users/' + e.accountId}>
                        {e.account.displayName}
                        <small className="admin-cell-sub">@{e.account.username}</small>
                      </Link>
                    </td>
                    <td>
                      <span className="admin-status">{walletKindLabel(e.kind)}</span>
                    </td>
                    <td
                      className={
                        e.amount > 0 ? 'admin-positive' : e.amount < 0 ? 'admin-negative' : ''
                      }
                    >
                      {e.amount > 0 ? '+' : ''}
                      {formatCoins(e.amount)}
                    </td>
                    <td>{formatCoins(e.balanceAfter)}</td>
                    <td className="admin-wrap">{e.reason}</td>
                    <td className="muted">{dateTime(e.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageSize={20}
          total={ledger.data?.total ?? 0}
          onChange={(p) =>
            setParams((q) => {
              q.set('page', String(p))
              return q
            })
          }
        />
      </section>
      <Modal
        open={Boolean(mode)}
        wide={mode !== 'coins' && mode !== 'xu'}
        onClose={() => !action.busy && setMode(null)}
        title={
          mode === 'coins'
            ? 'Điều chỉnh ví Vàng'
            : mode === 'xu'
              ? 'Điều chỉnh ví Xu'
              : mode === 'collection'
                ? 'Tặng bộ sưu tập'
                : 'Tặng skin'
        }
        description={'Người nhận: ' + (user.data?.user.displayName ?? '')}
      >
        {mode === 'coins' ? (
          <form
            className="admin-form"
            onSubmit={(e) => {
              e.preventDefault()
              const d = new FormData(e.currentTarget)
              void action.run(async () => {
                await platformApi('/admin/users/' + accountId + '/coins', {
                  amount: Number(d.get('amount')),
                  reason: d.get('reason'),
                  requestId
                })
                await refresh()
                setMode(null)
                toast('Đã điều chỉnh số dư Vàng.')
              })
            }}
          >
            <p className="admin-info">
              Số dư hiện tại: {formatCoins(user.data?.user.balance ?? 0)} Vàng. Nhập số dương để tặng
              Vàng, số âm để thu hồi. Ví không được âm.
            </p>
            <label>
              Số Vàng điều chỉnh
              <input
                name="amount"
                type="number"
                min="-1000000"
                max="1000000"
                step="1"
                required
                defaultValue={1000}
              />
            </label>
            <label>
              Lý do
              <textarea name="reason" required minLength={3} maxLength={300} rows={3} />
            </label>
            {action.error && (
              <p role="alert" className="field-error">
                {action.error}
              </p>
            )}
            <Button busy={action.busy}>Xác nhận điều chỉnh</Button>
          </form>
        ) : mode === 'xu' ? (
          <form
            className="admin-form"
            onSubmit={(e) => {
              e.preventDefault()
              const d = new FormData(e.currentTarget)
              void action.run(async () => {
                await platformApi('/admin/users/' + accountId + '/xu', {
                  amount: Number(d.get('amount')),
                  reason: d.get('reason'),
                  requestId
                })
                await refresh()
                setMode(null)
                toast('Đã điều chỉnh số dư Xu.')
              })
            }}
          >
            <p className="admin-info">
              Số dư Xu hiện tại: {formatCoins(xuWallet.data?.balance ?? 0)} Xu (đang khóa {formatCoins(xuWallet.data?.held ?? 0)} Xu). Đã cược {formatCoins(xuStats.data?.totalWagered ?? 0)} Xu · đã thắng {formatCoins(xuStats.data?.totalWon ?? 0)} Xu ({xuStats.data?.wins ?? 0} thắng / {xuStats.data?.losses ?? 0} thua). Nhập số dương để tặng Xu, số âm để thu hồi.
            </p>
            <label>
              Số Xu điều chỉnh
              <input name="amount" type="number" min="-100000000" max="100000000" step="1" required defaultValue={1000} />
            </label>
            <label>
              Lý do
              <textarea name="reason" required minLength={3} maxLength={300} rows={3} />
            </label>
            {action.error && (
              <p role="alert" className="field-error">
                {action.error}
              </p>
            )}
            <Button busy={action.busy}>Xác nhận điều chỉnh</Button>
          </form>
        ) : (
          <div className="admin-form">
            {!preview ? (
              <>
                {mode === 'collection' ? (
                  <label>
                    Bộ sưu tập
                    <select value={collection} onChange={(e) => setCollection(e.target.value)}>
                      <option value="">Chọn bộ sưu tập</option>
                      {summary.data?.collections.map((c) => (
                        <option value={c.name} key={c.name}>
                          {c.name} · {c.count} vật phẩm
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="admin-gift-picker">
                    {catalog.data?.items.map((s) => (
                      <label key={s.id}>
                        <input
                          type="checkbox"
                          checked={selected.includes(s.id)}
                          onChange={(e) =>
                            setSelected((a) =>
                              e.target.checked ? [...a, s.id] : a.filter((id) => id !== s.id)
                            )
                          }
                        />
                        <span>
                          <strong>{s.name}</strong>
                          <small>
                            {CATEGORY_LABELS[s.category]} · {s.collection}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <label>
                  Lý do tặng
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    minLength={3}
                    maxLength={300}
                    rows={2}
                  />
                </label>
                <Button
                  busy={action.busy}
                  disabled={
                    reason.trim().length < 3 ||
                    (mode === 'collection' ? !collection : !selected.length)
                  }
                  onClick={() =>
                    void action.run(async () =>
                      setPreview(
                        await platformApi<Preview>(
                          '/admin/users/' + accountId + '/gifts/preview',
                          mode === 'collection' ? { collection } : { skinIds: selected }
                        )
                      )
                    )
                  }
                >
                  Xem trước quà tặng
                </Button>
              </>
            ) : (
              <>
                <p className="admin-info">
                  Tặng {preview.added} skin mới cho <strong>{preview.user.displayName}</strong>. Bỏ
                  qua {preview.skipped} món đã sở hữu. Không trừ Vàng và không tự trang bị.
                </p>
                <div className="admin-gift-review">
                  {preview.items.map((i) => (
                    <div key={i.skin.id}>
                      <span>{i.skin.name}</span>
                      <span className="admin-status">{i.owned ? 'Đã có · bỏ qua' : 'Sẽ tặng'}</span>
                    </div>
                  ))}
                </div>
                <p className="hint">Lý do: {reason}</p>
                <div className="admin-editor-actions">
                  <Button
                    variant="secondary"
                    disabled={action.busy}
                    onClick={() => setPreview(null)}
                  >
                    Quay lại
                  </Button>
                  <Button
                    busy={action.busy}
                    disabled={!preview.added}
                    onClick={() =>
                      void action.run(async () => {
                        const result = await platformApi<{ added: number; skipped: number }>(
                          '/admin/users/' + accountId + '/gifts',
                          { skinIds: preview.items.map((i) => i.skin.id), reason, requestId }
                        )
                        await refresh()
                        setMode(null)
                        toast(`Đã tặng ${result.added} skin, bỏ qua ${result.skipped} món đã có.`)
                      })
                    }
                  >
                    Xác nhận tặng {preview.added} skin
                  </Button>
                </div>
              </>
            )}
            {action.error && (
              <p role="alert" className="field-error">
                {action.error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
