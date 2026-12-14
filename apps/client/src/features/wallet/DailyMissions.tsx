import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { DailyMissionsView } from '@multigame/contracts/cosmetics'
import { CheckCircle2, Target } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, Loading } from '../../components/feedback/Feedback'
import { Button } from '../../components/ui/Button'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useVietnamDayRefresh } from '../../hooks/useVietnamDayRefresh'
import { platformApi } from '../../services/api'
import { toast } from '../../stores/feedback.store'
import '../../styles/journey.css'

export function DailyMissions() {
  useVietnamDayRefresh()
  const client = useQueryClient()
  const query = useApiQuery<DailyMissionsView>('xu-missions', '/xu/missions')
  const missions = query.data?.missions ?? []
  const claim = useMutation({
    mutationFn: (id: string) => platformApi<{ alreadyClaimed: boolean; credited: number }>(`/xu/missions/${id}/claim`, {}),
    onSuccess: async result => {
      toast(result.alreadyClaimed ? 'Bạn đã nhận thưởng nhiệm vụ này.' : `Đã nhận thêm ${result.credited} Xu.`)
      await Promise.all(['xu-missions', 'xu-wallet', 'my-xu-ledger'].map(key => client.invalidateQueries({ queryKey: [key] })))
    },
    onError: () => { void query.refetch() }
  })
  return <section className="surface mission-board" aria-labelledby="mission-title">
    <header className="wallet-card-heading">
      <div><h2 id="mission-title"><Target size={19} /> Nhiệm vụ hôm nay</h2>
        <p>Làm mới lúc 0 giờ Việt Nam. Mỗi phần thưởng chỉ nhận một lần.</p></div>
      <Link className="wallet-text-link" to="/profile?tab=progress">Xem hành trình</Link>
    </header>
    {query.isPending ? <Loading /> : query.error ? <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      : !missions.length ? <EmptyState title="Chưa có nhiệm vụ" description="Hãy trở lại sau để xem thử thách mới." />
        : <ul>{missions.map(m => <li key={m.id} className={m.claimed ? 'is-claimed' : ''}>
          <div><strong>{m.title}</strong><p>{m.description}</p></div>
          <div className="mission-meter">
            <progress max={m.target} value={Math.min(m.target, m.progress)} aria-label={m.title} />
            <small>{Math.min(m.target, m.progress)}/{m.target}</small>
          </div>
          {m.claimed ? <span role="status"><CheckCircle2 size={16} /> Đã nhận {m.reward} Xu</span>
            : m.completed ? <Button busy={claim.isPending && claim.variables === m.id} disabled={claim.isPending}
              aria-label={`Nhận ${m.reward} Xu · ${m.title}`} onClick={() => claim.mutate(m.id)}>Nhận {m.reward} Xu</Button>
              : <Link className="btn secondary" to="/">Chơi ngay · +{m.reward} Xu</Link>}
        </li>)}</ul>}
    {claim.error && <p role="alert" className="field-error">{claim.error.message}</p>}
  </section>
}
