import { memo } from 'react'
import { meoCards, type MeoKind } from '@multigame/contracts/meono'
import { GAME_META } from '../../constants/games'
import { Modal } from '../../components/ui/Modal'

export const kinds = Object.keys(meoCards) as MeoKind[]
export const label = (kind: MeoKind) => meoCards[kind][0]
export const hint = (kind: MeoKind) => meoCards[kind][2] ?? 'Ghép 2 mèo cùng loại để bốc mù, ghép 3 để gọi tên lá muốn lấy.'
export const isCat = (kind: MeoKind) => !meoCards[kind][2]

export const Face = memo(function Face({ kind }: { kind?: MeoKind | null }) {
  return <img className="mn-face" decoding="async" draggable={false} alt={kind ? label(kind) : 'Mặt sau bài'}
    src={`/skins/meono/cards/${kind ? meoCards[kind][1] : 'back'}.png`} />
})

export function Guide({ close }: { close: () => void }) {
  return <Modal open wide title="Sổ tay Mèo Nổ" onClose={close}>
    <ol className="mn-rules">{GAME_META.MEONO.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
    <div className="mn-catalog">{kinds.map(kind => <article key={kind}>
      <Face kind={kind} /><div><strong>{label(kind)}</strong><p>{hint(kind)}</p></div>
    </article>)}</div>
  </Modal>
}
