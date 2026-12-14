import { Sparkles, Volume2 } from 'lucide-react'
import type { SkinItem } from '@multigame/contracts/cosmetics'
import { ChessPiece } from '../../../games/chess/components/ChessPiece'
import { mediaUrl } from '../../../utils/media'
import { appearanceStyle } from '../hooks/useCosmetics'
import { resolveUnoSkin } from '../../../games/uno/skin'

export function SkinArtwork({ item, className = '' }: { item: SkinItem; className?: string }) {
  const piece = item.theme.pieces?.red?.K || item.theme.pieces?.black?.K
  const board = item.theme.gridImage || item.theme.boardImage || item.previewImage
  const uno = item.category.startsWith('UNO_') ? resolveUnoSkin({ [item.category]: item }) : undefined
  return <div className={`skin-product-art ${className}`} style={{
    ...appearanceStyle({ [item.category]: item }),
    backgroundImage: item.previewImage ? `url("${mediaUrl(item.previewImage)}")` : undefined
  }} aria-hidden="true">
    {item.category.includes('FRAME') && item.theme.frameImage
      ? <img className="skin-product-frame" src={mediaUrl(item.theme.frameImage)} alt="" loading="lazy" />
      : item.category === 'PIECES' ? <span className="skin-product-piece"><ChessPiece piece="N" /></span>
        : item.category === 'XQ_PIECES' && piece ? <img className="skin-product-piece xq-product-piece" src={mediaUrl(piece)} alt="" loading="lazy" />
          : item.category === 'XQ_BOARD' && board ? <img className="skin-product-board" src={mediaUrl(board)} alt="" loading="lazy" />
           : item.category === 'SOUND' || item.category === 'XQ_SOUND' || item.category === 'UNO_SOUND' ? <Volume2 size={34} />
             : uno ? <img className="skin-product-board" src={item.category === 'UNO_CARDS' ? uno.cardBack : item.category === 'UNO_UI' ? uno.ui.btnMot : uno.tableLandscape} alt="" loading="lazy" />
            : item.category.includes('EFFECT') ? <Sparkles size={34} />
              : <span className="skin-product-checker" />}
  </div>
}
