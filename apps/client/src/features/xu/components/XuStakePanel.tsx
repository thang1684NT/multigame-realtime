import { useState } from 'react'
import { Coins, LockKeyhole, XCircle } from 'lucide-react'
import type { ActiveRoom } from '@multigame/contracts'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import { formatCoins } from '../../cosmetics/constants'
import { XU_MAX_STAKE, XU_MIN_STAKE, XU_STAKE_PRESETS, useXuWallet } from '../hooks'

/**
 * Pre-match Xu escrow panel for casual CARO/CHESS/XIANGQI rooms.
 * Both players must accept (escrow) before the host can start; RANKED and bot rooms never render it.
 */
export function XuStakePanel({ room }: { room: ActiveRoom }) {
  const action = useRoomActions()
  const account = useAppStore(state => state.account)
  const socket = useAppStore(state => state.socket)
  const xuWallet = useXuWallet()
  const [custom, setCustom] = useState('')
  const self = room.players.find(player => player.socketId === socket?.id)
  const applicable = ['CARO', 'CHESS', 'XIANGQI'].includes(room.game)
    && room.settings?.mode !== 'RANKED'
    && !room.players.some(player => player.isBot)
    && Boolean(self)
  if (!applicable) return null
  const host = room.hostSocketId === socket?.id
  const stake = room.settings?.xuStake ?? XU_MIN_STAKE
  const acceptedBy = room.settings?.xuAcceptedBy ?? []
  const selfAccepted = Boolean(account && acceptedBy.includes(account.id))
  const bothAccepted = room.players.length === 2
    && room.players.every(player => player.accountId !== undefined && acceptedBy.includes(player.accountId))
  const balance = xuWallet.data?.balance ?? 0
  const configure = (value: number) =>
    void action.run(() => action.command('room:xu-configure', { code: room.code, stake: value }))
  const accept = () =>
    void action.run(() => action.command('room:xu-accept', { code: room.code, requestId: crypto.randomUUID() }))
  const cancel = () =>
    void action.run(() => action.command('room:xu-cancel', { code: room.code }))
  const customValue = Number(custom)
  return (
    <section className="xu-stake-panel surface" aria-labelledby="xu-stake-heading">
      <header>
        <h3 id="xu-stake-heading"><Coins size={17} />Đặt Xu cho ván này</h3>
        <span aria-label={`Số dư Xu ${balance}`}>
          {xuWallet.isLoading ? 'Đang tải ví Xu…' : xuWallet.error
            ? <button type="button" className="link-button" onClick={() => void xuWallet.refetch()}>Không tải được ví Xu · Thử lại</button>
            : <>Ví Xu: <strong>{formatCoins(balance)} Xu</strong>{(xuWallet.data?.held ?? 0) > 0 ? ` · đang khóa ${formatCoins(xuWallet.data!.held)} Xu` : ''}</>}
        </span>
      </header>
      <p>Mỗi người đặt <strong>{formatCoins(stake)} Xu</strong>. Người thắng nhận toàn bộ Xu cược của 2 người (trừ phí 5%), hòa được hoàn lại.</p>
      <ol className="xu-stake-players" aria-label="Trạng thái đặt Xu">
        {room.players.map(player => {
          const accepted = player.accountId !== undefined && acceptedBy.includes(player.accountId)
          return (
            <li key={player.socketId}>
              <span>{player.nickname}</span>
              <em className={accepted ? 'accepted' : ''}>{accepted ? 'Đã đặt Xu' : 'Chưa đặt'}</em>
            </li>
          )
        })}
      </ol>
      {host && (
        <div className="xu-stake-presets" role="group" aria-label="Chọn mức cược Xu">
          {XU_STAKE_PRESETS.map(value => (
            <button
              type="button"
              key={value}
              className={value === stake ? 'active' : ''}
              aria-pressed={value === stake}
              disabled={Boolean(action.busy)}
              onClick={() => void action.run(async () => { await action.command('room:xu-configure', { code: room.code, stake: value }) })}
            >
              {formatCoins(value)}
            </button>
          ))}
        </div>
      )}
      {host && (
        <form
          className="xu-stake-custom"
          onSubmit={event => { event.preventDefault(); if (Number.isInteger(customValue)) configure(customValue) }}
        >
          <Field id="xu-stake-custom" label={`Mức tùy chỉnh (${XU_MIN_STAKE}–${XU_MAX_STAKE} Xu)`}>
            <input
              id="xu-stake-custom"
              type="number"
              min={XU_MIN_STAKE}
              max={XU_MAX_STAKE}
              step={50}
              value={custom}
              onChange={event => setCustom(event.target.value)}
              placeholder={String(stake)}
            />
          </Field>
          <Button type="submit" variant="secondary" busy={Boolean(action.busy)} disabled={Boolean(action.busy) || !Number.isInteger(customValue) || customValue < XU_MIN_STAKE || customValue > XU_MAX_STAKE}>
            Đặt mức này
          </Button>
        </form>
      )}
      <div className="xu-stake-actions">
        {!selfAccepted ? (
          <Button busy={Boolean(action.busy)} onClick={accept} disabled={xuWallet.isLoading || balance < stake}>
            <LockKeyhole size={16} />Đặt {formatCoins(stake)} Xu
          </Button>
        ) : (
          <Button variant="secondary" busy={Boolean(action.busy)} onClick={cancel}>
            <XCircle size={16} />Hủy đặt Xu
          </Button>
        )}
        <span aria-live="polite">{bothAccepted ? 'Đã khóa Xu của cả hai — chủ phòng có thể bắt đầu.' : 'Chờ cả hai người đặt Xu để bắt đầu ván.'}</span>
      </div>
      {!selfAccepted && !xuWallet.isLoading && balance < stake && (
        <p className="field-error">Bạn chưa đủ Xu cho mức này. Điểm danh tại Ví hoặc đổi từ Vàng (1 Vàng = 1.000 Xu).</p>
      )}
    </section>
  )
}
