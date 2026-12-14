import type { ActiveRoom } from '@multigame/contracts'
import { useDialog } from '../../../components/ui/DialogProvider'
import { useRoomActions } from '../../../features/room/hooks/useRoomActions'
import { useAppStore } from '../../../stores/app.store'
import { XiangqiButton, XiangqiIcon } from './XiangqiUi'

export function XiangqiMatchActions({ room, compact = false }: { room: ActiveRoom; compact?: boolean }) {
  const { socket, connected } = useAppStore(), action = useRoomActions(), dialog = useDialog()
  const state = room.xiangqiState, mine = room.players.some(player => player.socketId === socket?.id)
  if (!mine || !state || state.winner) return compact ? null : <p className="xq-muted">{state?.winner ? 'Ván đấu đã khép lại.' : mine ? 'Sẵn sàng để khai cuộc.' : 'Bạn đang xem kỳ cuộc.'}</p>
  const drawLabel = state.drawOffer ? state.drawOffer === socket?.id ? 'Hủy đề nghị hòa' : 'Đồng ý hòa' : 'Đề nghị hòa'
  return <div className={compact ? 'xq-match-actions xq-actions-compact' : 'xq-match-actions'}>
    <div className="xq-action-pair">
      <XiangqiButton variant="secondary" aria-label={drawLabel} title={compact ? drawLabel : undefined} busy={action.busy} disabled={!connected}
        className={state.drawOffer && state.drawOffer !== socket?.id ? 'xq-incoming-draw' : ''}
        onClick={() => void action.run(() => action.command('xiangqi:draw', { code: room.code }))}>
        <XiangqiIcon name="draw" size={compact ? 20 : 16} /><span className={compact ? 'sr-only' : undefined}>{drawLabel}</span>
      </XiangqiButton>
      <XiangqiButton variant="danger" aria-label="Đầu hàng" title={compact ? 'Đầu hàng' : undefined} busy={action.busy} disabled={!connected}
        onClick={() => void action.run(async () => { if (await dialog.confirm('Đầu hàng ván cờ tướng này?')) await action.command('match:resign', { code: room.code }) })}>
        <XiangqiIcon name="resign" size={compact ? 20 : 15} /><span className={compact ? 'sr-only' : undefined}>Đầu hàng</span>
      </XiangqiButton>
    </div>
    {state.drawOffer && <p className="xq-callout xq-draw-notice" role="status">{state.drawOffer === socket?.id ? 'Đã gửi đề nghị hòa.' : 'Đối thủ đề nghị hòa.'}</p>}
    {action.error && <p className="field-error" role="alert">{action.error}</p>}
  </div>
}
