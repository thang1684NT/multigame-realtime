import { useState } from 'react'
import { RefreshCw, Volume2 } from 'lucide-react'
import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import { resolveUnoSkin, unoFacePath } from '../../../games/uno/skin'

export function UnoSkinPreview({ equipped }: { equipped: SkinLoadout }) {
  const [flipped, setFlipped] = useState(false)
  const [soundError, setSoundError] = useState(false)
  const skin = resolveUnoSkin(equipped)
  const face = unoFacePath(skin, { id: 'preview', color: 'RED', type: 'NUMBER', value: 7 })
  const play = () => {
    setSoundError(false)
    void new Audio(skin.sfx.motCall).play().catch(() => setSoundError(true))
  }
  return <section className="uno-shop-preview" aria-label="Xem trước bàn MỘT!" style={{ backgroundImage: `url("${skin.tableLandscape}")` }}>
    <div className="mot-preview-cards">
      <img src={skin.cardBack} alt="Mặt sau bộ bài" />
      <img src={skin.ui.directionCw} alt="Chiều đánh bài" />
      <img key={String(flipped)} src={flipped ? skin.cardBack : face} alt={flipped ? 'Lá bài úp' : 'Lá đỏ 7'} />
    </div>
    <div className="preview-controls">
      <button type="button" onClick={() => setFlipped(value => !value)}><RefreshCw size={14} />Lật bài</button>
      <button type="button" onClick={play}><Volume2 size={14} />Nghe hô MỘT!</button>
    </div>
    {soundError && <span role="status">Chưa phát được âm thanh.</span>}
  </section>
}
