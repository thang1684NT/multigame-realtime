import { useState, type FormEvent } from 'react'
import { RefreshCw } from 'lucide-react'
import type { AdminPage } from '@multigame/contracts/admin'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/Field'
import { useAction } from '../../../hooks/useAction'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { formatCoins } from '../../cosmetics/constants'
import { gameLabel } from '../labels'
import { Pagination } from './AdminShared'
import '../../../styles/admin-bot-finance.css'

const path = '/admin/xu/bot-finance'
const queryKey = 'admin-bot-finance'
const fields = [
  ['maxStake', 'Xu mỗi trận'], ['maxConcurrent', 'Số trận cùng lúc'],
  ['maxHeld', 'Tổng Xu đang giữ'], ['dailyFundingCap', 'Xu cấp mỗi ngày']
] as const
type Limits = Record<typeof fields[number][0], number>
type Summary = {
  limits: Limits; concurrent: number; held: number; fundedToday: number; realizedNet: number
  funded: number; refunded: number; potIncome: number; rake: number; botWins: number; playerWins: number; playerPayout: number
}
type Transaction = {
  id: string; createdAt: string; kind: string; amount: number; balanceAfter: number; reason: string
  matchStake: { roomCode: string; game: string; playerA: { displayName: string } } | null
}
type Activity = {
  id: string; createdAt: string; action: string; actor: string; targetId: string | null; rooms: string[]
  limits: { before: Limits; after: Limits } | null
}
const kinds: Record<string, string> = {
  BOT_STAKE_FUND: 'Cấp Xu cho bot', BOT_STAKE_REFUND: 'Hoàn Xu về quỹ',
  BOT_POT_INCOME: 'Bot thắng cược', RAKE_INCOME: 'Thu phí trận đấu'
}
const actions: Record<string, string> = {
  VIRTUAL_CONFIG_UPDATE: 'Cập nhật cấu hình phòng ảo', VIRTUAL_CREATE: 'Tạo phòng ảo',
  VIRTUAL_EDIT: 'Sửa phòng ảo', VIRTUAL_RETIRE: 'Yêu cầu đóng phòng ảo', XU_BOT_LIMITS_UPDATE: 'Đổi giới hạn Xu của bot'
}
const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' })
const cap = (value: number) => value ? formatCoins(value) : 'Không giới hạn'
const signed = (value: number) => `${value > 0 ? '+' : ''}${formatCoins(value)} Xu`
const refresh = () => queryClient.invalidateQueries({ queryKey: [queryKey] })

function LimitsForm({ limits }: { limits: Limits }) {
  const action = useAction()
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = Object.fromEntries(fields.map(([key]) => [key, Number(form.get(key))]))
    void action.run(async () => {
      await platformApi<Limits>(`${path}/limits`, body, 'PUT')
      await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ['admin-virtual-rooms'] })])
      toast('Đã lưu giới hạn Xu của bot.')
    })
  }
  return (
    <form className="surface bot-finance-panel" onSubmit={save} aria-labelledby="bot-limits-title">
      <div>
        <h3 id="bot-limits-title">Giới hạn cấp Xu cho bot</h3>
        <p id="bot-limits-help">Nhập 0 để bỏ từng giới hạn. Giới hạn mới chỉ áp dụng khi cấp Xu cho trận mới.</p>
      </div>
      <div className="bot-finance-grid" key={JSON.stringify(limits)}>
        {fields.map(([key, label]) => (
          <Field key={key} id={`bot-${key}`} label={label}>
            <Input id={`bot-${key}`} name={key} defaultValue={limits[key]} type="number" inputMode="numeric"
              min={0} max={key === 'maxStake' ? 10_000_000 : 2_000_000_000} step={1} required
              aria-describedby="bot-limits-help" disabled={action.busy} />
          </Field>
        ))}
      </div>
      {action.error && <p role="alert" className="field-error">{action.error}</p>}
      <div><Button type="submit" busy={action.busy}>Lưu giới hạn Xu</Button></div>
    </form>
  )
}

function Totals({ data }: { data: Summary }) {
  const { limits } = data
  const usage = [
    ['Trận đang giữ Xu', data.concurrent, limits.maxConcurrent],
    ['Xu quỹ đang giữ', data.held, limits.maxHeld],
    ['Xu đã cấp hôm nay', data.fundedToday, limits.dailyFundingCap]
  ] as const
  const totals = [
    ['Đã cấp cho bot', data.funded], ['Đã hoàn về quỹ', data.refunded], ['Bot thắng sau phí', data.potIncome],
    ['Phí đã thu', data.rake], ['Đã trả người thắng', data.playerPayout]
  ] as const
  return (
    <section className="surface bot-finance-panel" aria-label="Thống kê Xu của bot">
      <dl className="bot-finance-grid">
        {usage.map(([label, value, max]) => (
          <div className="bot-finance-stat" key={label}>
            <dt>{label}</dt>
            <dd>{formatCoins(value)}<small>{max && value >= max ? 'Đã đạt giới hạn' : 'Giới hạn'} · {cap(max)}</small></dd>
          </div>
        ))}
        <div className="bot-finance-stat">
          <dt>Lãi/lỗ lũy kế của quỹ</dt>
          <dd className={data.realizedNet < 0 ? 'admin-negative' : 'admin-positive'}>{signed(data.realizedNet)}
            <small>Đã tính phí, loại trừ Xu đang giữ</small>
          </dd>
        </div>
      </dl>
      <p>Hạn mức ngày tính từ 0 giờ Việt Nam. Xu đã hoàn vẫn tính vào tổng cấp trong ngày.</p>
      <div className="bot-finance-heading">
        <h3>Thu chi lũy kế</h3>
        <span>Bot thắng {formatCoins(data.botWins)} trận · Người chơi thắng {formatCoins(data.playerWins)} trận</span>
      </div>
      <dl className="bot-finance-totals">
        {totals.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatCoins(value)} Xu</dd></div>)}
      </dl>
    </section>
  )
}

function LedgerItem({ row }: { row: Transaction }) {
  const stake = row.matchStake
  return (
    <li>
      <time dateTime={row.createdAt}>{when.format(new Date(row.createdAt))}</time>
      <div>
        <strong>{kinds[row.kind] ?? row.kind}</strong>
        <small>{stake ? `${gameLabel(stake.game)} · ${stake.roomCode} · ${stake.playerA.displayName}` : row.reason}</small>
      </div>
      <div className="bot-finance-amount">
        <strong className={row.amount < 0 ? 'admin-negative' : 'admin-positive'}>{signed(row.amount)}</strong>
        <small>Quỹ hệ thống còn {formatCoins(row.balanceAfter)} Xu</small>
      </div>
    </li>
  )
}

function ActivityItem({ row }: { row: Activity }) {
  const { limits } = row
  const target = row.rooms.length ? row.rooms.join(', ') : row.targetId
  return (
    <li>
      <time dateTime={row.createdAt}>{when.format(new Date(row.createdAt))}</time>
      <div>
        <strong>{actions[row.action] ?? row.action}</strong>
        <small>{row.actor}{target && !limits && row.action !== 'VIRTUAL_CONFIG_UPDATE' && ` · ${target}`}</small>
        {limits && fields.map(([key, label]) => limits.before[key] !== limits.after[key] && (
          <small key={key}>{label} · {cap(limits.before[key])} → {cap(limits.after[key])}</small>
        ))}
      </div>
    </li>
  )
}

function History() {
  const [view, setView] = useState<'history' | 'activity'>('history')
  const [page, setPage] = useState(1)
  const query = useApiQuery<AdminPage<Transaction | Activity>>(queryKey, `${path}/${view}?page=${page}&pageSize=10`)
  const { data } = query
  return (
    <section className="surface bot-finance-panel" aria-label="Lịch sử giao dịch và quản trị">
      <div className="bot-finance-heading">
        <h3>Lịch sử · Giờ Việt Nam</h3>
        <div className="bot-finance-switch" role="group" aria-label="Loại lịch sử">
          {(['history', 'activity'] as const).map(key => (
            <Button key={key} type="button" variant={view === key ? 'secondary' : 'ghost'} aria-pressed={view === key}
              onClick={() => { setView(key); setPage(1) }}>{key === 'history' ? 'Giao dịch Xu' : 'Nhật ký quản trị'}</Button>
          ))}
        </div>
      </div>
      {query.isLoading ? <Loading label="Đang tải lịch sử…" /> : query.error ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : !data?.items.length ? (
        <EmptyState title={view === 'history' ? 'Chưa có giao dịch Xu của bot' : 'Chưa có thao tác quản trị phòng ảo hoặc giới hạn Xu'} />
      ) : (
        <ul className="bot-finance-list">
          {data.items.map(row => 'kind' in row ? <LedgerItem key={row.id} row={row} /> : <ActivityItem key={row.id} row={row} />)}
        </ul>
      )}
      {data && (data.total > data.pageSize || page > 1) && (
        <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
      )}
    </section>
  )
}

export function AdminBotFinance() {
  const summary = useApiQuery<Summary>(queryKey, path)
  return (
    <div className="bot-finance">
      <div className="bot-finance-heading">
        <div>
          <h2>Tài chính Xu của tất cả bot</h2>
          <p>Bao gồm mọi trận người đấu với bot được quỹ hệ thống cấp Xu trên toàn nền tảng.</p>
        </div>
        <Button type="button" variant="secondary" busy={summary.isFetching} onClick={() => void refresh()}>
          <RefreshCw size={15} aria-hidden="true" />Tải lại tài chính
        </Button>
      </div>
      {summary.isLoading && <Loading label="Đang tải tài chính Xu của bot…" />}
      {summary.error && <ErrorState message={summary.error.message} retry={() => void summary.refetch()} />}
      {summary.data && <><Totals data={summary.data} /><LimitsForm limits={summary.data.limits} /></>}
      <History />
    </div>
  )
}
