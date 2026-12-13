import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { TopupOrderView, TopupPackage } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { queryClient } from '../../../lib/query-client'
import { toast } from '../../../stores/feedback.store'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import { formatCoins } from '../../cosmetics/constants'
import { AdminHeading, dateTime } from './AdminShared'

type OrdersResponse = { items: TopupOrderView[]; total: number; statsVnd: number; statsCoinsCredited: number }

export default function AdminTopups() {
  const action = useAction()
  const [busyId, setBusyId] = useState('')
  const orders = useApiQuery<OrdersResponse>('admin-topups', '/admin/topups?pageSize=50')
  const packages = useApiQuery<{ packages: TopupPackage[] }>('admin-topup-packages', '/payments/packages')
  const refresh = async () => {
    await Promise.all(['admin-topups', 'admin-topup-packages'].map(key => queryClient.invalidateQueries({ queryKey: [key] })))
  }
  const reconcile = (id: string) => {
    setBusyId(id)
    void action.run(async () => {
      const result = await platformApi<{ result: string }>(`/admin/topups/${id}/reconcile`, {})
      await refresh()
      toast(`Đối soát đơn: ${result.result}`)
    }).finally(() => setBusyId(''))
  }
  const togglePackage = (pkg: TopupPackage) => {
    void action.run(async () => {
      await platformApi(`/admin/topup-packages/${pkg.id}`, { active: !pkg.active }, 'PATCH')
      await refresh()
      toast(pkg.active ? 'Đã tắt gói nạp.' : 'Đã mở lại gói nạp.')
    })
  }

  return <>
    <AdminHeading title="Đơn nạp PayOS" description="Đối soát giao dịch nạp Vàng; Vàng chỉ được cộng sau khi PayOS xác nhận qua webhook hoặc đối soát." />
    <div className="admin-kpi-grid compact">
      <div className="admin-kpi"><div><span>Tiền nạp đã xác nhận</span></div><strong>{orders.data ? orders.data.statsVnd.toLocaleString('vi-VN') + 'đ' : '—'}</strong></div>
      <div className="admin-kpi"><div><span>Vàng đã cấp từ nạp</span></div><strong>{orders.data ? formatCoins(orders.data.statsCoinsCredited) : '—'}</strong></div>
      <div className="admin-kpi"><div><span>Tổng đơn</span></div><strong>{orders.data?.total ?? '—'}</strong></div>
    </div>
    {action.error && <p role="alert" className="field-error">{action.error}</p>}
    <section className="surface admin-table-panel">
      <div className="admin-section-heading padded"><h2>Gói nạp</h2></div>
      {packages.isLoading ? <Loading /> : packages.error ? <ErrorState message={packages.error.message} retry={() => void packages.refetch()} /> : <ul className="wallet-list" style={{ padding: '0 20px' }}>
        {(packages.data?.packages ?? []).map(pkg => <li key={pkg.id}><span><strong>{pkg.name}</strong><small>{pkg.amountVnd.toLocaleString('vi-VN')}đ · {formatCoins(pkg.coins)} Vàng · v{pkg.version}</small></span><Button variant="secondary" onClick={() => togglePackage(pkg)} disabled={action.busy}>{pkg.active ? 'Đang mở · Tắt' : 'Đang tắt · Mở'}</Button></li>)}
      </ul>}
    </section>
    <section className="surface admin-table-panel">
      <div className="admin-section-heading padded"><h2>Đơn nạp gần đây</h2></div>
      {orders.isLoading ? <Loading /> : orders.error ? <ErrorState message={orders.error.message} retry={() => void orders.refetch()} /> : !orders.data?.items.length ? <EmptyState title="Chưa có đơn nạp" /> : <div className="admin-table-scroll">
        <table className="admin-table"><thead><tr><th>Mã đơn</th><th>Tiền nạp</th><th>Xu</th><th>Trạng thái</th><th>Ngày tạo</th><th /></tr></thead>
          <tbody>{orders.data.items.map(order => <tr key={order.id}>
            <td>{order.orderCode}</td><td>{order.amountVnd.toLocaleString('vi-VN')}đ</td><td>{formatCoins(order.coins)}</td>
            <td><span className="admin-status">{order.status}</span></td><td className="muted">{dateTime(order.createdAt)}</td>
            <td><Button variant="secondary" busy={busyId === order.id} onClick={() => reconcile(order.id)}><RefreshCw size={14} />Đối soát lại</Button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
  </>
}
