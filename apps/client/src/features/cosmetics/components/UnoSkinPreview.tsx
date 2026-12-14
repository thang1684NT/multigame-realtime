import { useRef, useState } from 'react'
import { RefreshCw, Volume2 } from 'lucide-react'
import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import { resolveUnoSkin, unoFacePath } from '../../../games/uno/skin'

export function UnoSkinPreview({ equipped }: { equipped: SkinLoadout }) {
  const [flipped, setFlipped] = useState(false)
  const [soundError, setSoundError] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const skin = resolveUnoSkin(equipped)
  const face = unoFacePath(skin, { id: 'preview', color: 'RED', type: 'NUMBER', value: 7 })
  const play = () => {
    const player = audio.current
    if (!player) return
    setSoundError(false)
    player.currentTime = 0
    void player.play().catch(() => setSoundError(true))
  }
  return <section className="uno-shop-preview" aria-label="Xem trước bàn MỘT!" style={{ backgroundImage: `url("${skin.tableLandscape}")` }}>
    <div className="mot-preview-cards">
      <img src={skin.cardBack} alt="Mặt sau bộ bài" />
      <img src={skin.ui.directionCw} alt="Chiều đánh bài" />
      <img key={String(flipped)} src={flipped ? skin.cardBack : face} alt={flipped ? 'Lá bài úp' : 'Lá đỏ 7'} />
    </div>
    <audio ref={audio} src={skin.sfx.motCall} preload="none" />
    <div className="preview-controls">
      <button type="button" onClick={() => setFlipped(value => !value)}><RefreshCw size={14} />Lật bài</button>
      <button type="button" onClick={play}><Volume2 size={14} />Nghe hô MỘT!</button>
    </div>
    {soundError && <span role="status">Chưa phát được âm thanh.</span>}
  </section>
}
