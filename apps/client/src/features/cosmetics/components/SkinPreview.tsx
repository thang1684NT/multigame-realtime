import { useEffect, useRef, useState } from 'react'
import { Clock3, Crown, Play, Sparkles, Timer, Volume2 } from 'lucide-react'
import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import { ChessPiece } from '../../../games/chess/components/ChessPiece'
import { playGameSound } from '../../../games/shared/hooks/turn-sound'
import { appearanceClasses, appearanceStyle } from '../hooks/useCosmetics'
import { mediaUrl } from '../../../utils/media'
import { BoardTexture } from './BoardTexture'
import { resolveSkinEffects } from '../runtime/registry'
import { CaptureEffect, ChessAnnouncements, FinishEffect } from '../runtime/ChessEffects'

const rows = ['rnbqkbnr', 'pppppppp', '........', '........', '....q...', '..N.....', 'PPPP.PPP', 'R.BQKBNR']
export function SkinPreview({ equipped, compact = false }: { equipped: SkinLoadout; compact?: boolean }) {
  const [event, setEvent] = useState<{ type: 'move' | 'capture' | 'finish'; key: number } | null>(null), [check, setCheck] = useState(false)
  const effects = resolveSkinEffects(equipped)
  const sequence = useRef(0)
  useEffect(() => {
    if (!event) return
    const timer = window.setTimeout(() => setEvent(null), event.type === 'finish' ? 3000 : effects.duration)
    return () => clearTimeout(timer)
  }, [event, effects.duration])
  const playerFrame = equipped.PLAYER_FRAME?.theme.frameImage
  const trigger = (type: 'move' | 'capture' | 'finish') => {
    setEvent({ type, key: ++sequence.current })
    playGameSound(type === 'finish' ? 'lost' : type, equipped.SOUND?.theme.sound ?? 'classic')
  }
  return (
    <section className={`skin-preview ${compact ? 'compact' : ''} ${appearanceClasses(equipped)}`} style={appearanceStyle(equipped)} aria-label="Xem trước skin trên bàn cờ">
      <span className="preview-caption"><span /> Xem trước bộ sưu tập</span>
      <div className="skin-preview-stage">
        {['Trắng', 'Đen'].map((side, index) => <div className={`preview-player preview-player-${index}`} key={side}>
          {playerFrame && <span className="preview-player-ornament" style={{ backgroundImage: `url("${mediaUrl(playerFrame)}")` }} aria-hidden="true" />}
          <div className="preview-identity"><div className="preview-avatar"><ChessPiece piece={index ? 'n' : 'N'} />{!index && <Crown size={16} />}</div>
          <div><strong>{index ? 'Chess Black' : 'Chess White'}</strong><small><i /> {index ? 'Đối thủ' : 'Bạn'} · {side}</small></div></div>
          <span className={`preview-turn-label ${!index ? 'is-active' : ''}`}>{index ? 'Đang chờ lượt' : 'Lượt của bạn'}</span>
          <div className="preview-clock"><Clock3 size={16} />4:57</div>
          <small className="preview-turn-time"><Timer size={13} />30s / lượt</small>
          {!index && <div className="preview-progress"><i /></div>}
          <div className="preview-captured-heading"><small>Quân đã ăn</small><b>1</b></div><div className="preview-captured"><ChessPiece piece={index ? 'P' : 'p'} /></div>
        </div>)}
        <div className="skin-preview-board-surround chess-board-surround">
          <ChessAnnouncements check={check} capture={event?.type === 'capture' ? { key: String(event.key), square: 'c3', piece: 'p', name: 'Tốt' } : null} effects={effects} />
          <div className="skin-preview-board" aria-label="Bàn cờ xem trước">
            {rows.join('').split('').map((piece, index) => <div key={index} className={`chess-cell ${((index % 8) + Math.floor(index / 8)) % 2 ? 'dark-square' : 'light-square'} ${index === 42 && event ? 'last-to' : ''}`}>
              <BoardTexture index={index} />
              {piece !== '.' && <span className={`piece-holder ${index === 42 && event ? 'piece-arrived' : ''}`} key={index === 42 ? event?.key : piece}><ChessPiece piece={piece} /></span>}
              {index === 42 && event?.type === 'capture' && <CaptureEffect key={event.key} event={{ key: String(event.key), square: 'c3', piece: 'p', name: 'Tốt' }} effects={effects} />}
            </div>)}
          </div>
          <FinishEffect event={event?.type === 'finish' ? { key: String(event.key), square: 'e8', reason: 'CHECKMATE' } : null} effects={effects} />
        </div>
      </div>
      {!compact && <div className="preview-controls">
        <button type="button" onClick={() => trigger('move')}><Play size={13} />Thử nước đi</button>
        <button type="button" onClick={() => trigger('capture')}><Sparkles size={13} />Thử ăn quân</button>
        <button type="button" onClick={() => trigger('finish')}><Crown size={13} />Thử kết liễu</button>
        <button type="button" aria-pressed={check} onClick={() => setCheck(!check)}>{check ? 'Bỏ chiếu tướng' : 'Thử chiếu tướng'}</button>
        <button type="button" onClick={() => playGameSound('turn', equipped.SOUND?.theme.sound ?? 'classic')}><Volume2 size={14} />Nghe âm thanh</button>
      </div>}
    </section>
  )
}
