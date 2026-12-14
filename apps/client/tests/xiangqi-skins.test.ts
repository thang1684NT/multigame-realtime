import { describe, expect, it } from 'vitest'
import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import {
  captureCaption, checkCaption, EMPTY_XIANGQI_SKIN, mateCaption,
  resolveXiangqiSkin, xiangqiPieceImage, xiangqiSkinClasses
} from '../src/features/xiangqi-skins'

const ink = '/skins/thuy-mac'
const loadout = {
  XQ_BOARD: {
    id: 'board', category: 'XQ_BOARD', name: 'Bàn cờ Thủy Mặc', slug: 'thuy-mac-xq-board',
    theme: { preset: 'thuy-mac', boardImage: `${ink}/board/board-surface.webp`, gridImage: `${ink}/board/board-surface-grid.webp`, accent: '#b23a2a' }
  },
  XQ_PIECES: {
    id: 'pieces', category: 'XQ_PIECES', name: 'Quân cờ Thủy Mặc', slug: 'thuy-mac-xq-pieces',
    theme: { preset: 'thuy-mac', pieces: { red: { K: `${ink}/pieces/red-K.png`, HIDDEN: `${ink}/pieces/red-HIDDEN.png` }, black: { K: `${ink}/pieces/black-K.png` } } }
  },
  XQ_BOARD_FRAME: {
    id: 'frame', category: 'XQ_BOARD_FRAME', name: 'Khung bàn Mực Cổ', slug: 'thuy-mac-xq-board-frame',
    theme: { preset: 'thuy-mac', frameImage: `${ink}/board/board-frame.png` }
  },
  XQ_SOUND: {
    id: 'sound', category: 'XQ_SOUND', name: 'Âm thanh Thủy Mặc', slug: 'thuy-mac-xq-sound',
    theme: { preset: 'thuy-mac', moveSound: `${ink}/audio/move.ogg`, captureSound: `${ink}/audio/capture.ogg`, checkSound: `${ink}/audio/check-win.ogg` }
  }
} as unknown as SkinLoadout

describe('xiangqi skin resolution', () => {
  it('leaves the board untouched when no xiangqi slot is equipped', () => {
    const skin = resolveXiangqiSkin({ BOARD: { theme: { preset: 'sakura' } } } as SkinLoadout)
    expect(skin.active).toBe(false)
    expect(skin).toEqual(EMPTY_XIANGQI_SKIN)
    expect(xiangqiSkinClasses(skin)).toBe('')
  })

  it('reads only the XQ_ slots so chess and xiangqi loadouts stay independent', () => {
    const skin = resolveXiangqiSkin(loadout)
    expect(skin.active).toBe(true)
    expect(skin.preset).toBe('thuy-mac')
    expect(skin.boardImage).toBe(`${ink}/board/board-surface.webp`)
    expect(skin.gridImage).toBe(`${ink}/board/board-surface-grid.webp`)
    expect(skin.boardFrameImage).toBe(`${ink}/board/board-frame.png`)
    expect(skin.sounds).toEqual({ move: `${ink}/audio/move.ogg`, capture: `${ink}/audio/capture.ogg`, check: `${ink}/audio/check-win.ogg` })
    expect(xiangqiSkinClasses(skin)).toContain('xq-has-grid-image')
    expect(xiangqiSkinClasses(skin)).toContain('xq-has-board-frame')
  })

  it('maps piece artwork per side and falls back to the concealed face', () => {
    const skin = resolveXiangqiSkin(loadout)
    expect(xiangqiPieceImage(skin, 'r', 'K')).toBe(`${ink}/pieces/red-K.png`)
    expect(xiangqiPieceImage(skin, 'r', 'N')).toBe(`${ink}/pieces/red-HIDDEN.png`)
    expect(xiangqiPieceImage(skin, 'r', null)).toBe(`${ink}/pieces/red-HIDDEN.png`)
    expect(xiangqiPieceImage(skin, 'b', 'K')).toBe(`${ink}/pieces/black-K.png`)
    expect(xiangqiPieceImage(skin, 'b', 'R')).toBe(`${ink}/pieces/red-HIDDEN.png`)
  })

  it('uses Vietnamese calligraphy captions for captures and endings', () => {
    expect(captureCaption('P')).toBe('Ăn Tốt')
    expect(captureCaption('R')).toBe('Ăn Xe')
    expect(captureCaption('N')).toBe('Ăn Mã')
    expect(captureCaption('C')).toBe('Ăn Pháo')
    expect(captureCaption(null)).toBe('Ăn Quân Úp')
    expect(checkCaption()).toBe('Chiếu Tướng')
    expect(mateCaption()).toBe('Chiếu Hết')
  })
})
