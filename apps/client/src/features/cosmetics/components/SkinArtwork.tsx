import { Sparkles, Volume2 } from 'lucide-react'
import type { SkinItem } from '@multigame/contracts/cosmetics'
import { ChessPiece } from '../../../games/chess/components/ChessPiece'
import { mediaUrl } from '../../../utils/media'
import { appearanceStyle } from '../hooks/useCosmetics'

export function SkinArtwork({ item, className = '' }: { item: SkinItem; className?: string }) {
  return <div className={`skin-product-art ${className}`} style={{
    ...appearanceStyle({ [item.category]: item }),
    backgroundImage: item.previewImage ? `url("${mediaUrl(item.previewImage)}")` : undefined
  }} aria-hidden="true">
    {item.category.includes('FRAME') && item.theme.frameImage
      ? <img className="skin-product-frame" src={mediaUrl(item.theme.frameImage)} alt="" loading="lazy" />
      : item.category === 'PIECES' ? <span className="skin-product-piece"><ChessPiece piece="N" /></span>
        : item.category === 'SOUND' ? <Volume2 size={34} />
          : item.category.includes('EFFECT') ? <Sparkles size={34} />
            : <span className="skin-product-checker" />}
  </div>
}
