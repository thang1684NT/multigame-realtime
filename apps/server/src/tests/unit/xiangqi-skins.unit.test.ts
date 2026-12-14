import { describe, expect, it } from 'vitest'
import { skinTheme } from '../../modules/cosmetics/cosmetics.schemas.js'

const ink = '/skins/thuy-mac'

describe('xiangqi skin theme schema', () => {
  it('accepts the thuy-mac board, pieces, effects and audio payload', () => {
    const parsed = skinTheme.parse({
      preset: 'thuy-mac',
      boardImage: `${ink}/board/board-surface.webp`,
      gridImage: `${ink}/board/board-surface-grid.webp`,
      pieces: {
        red: { K: `${ink}/pieces/red-K.png`, HIDDEN: `${ink}/pieces/red-HIDDEN.png` },
        black: { K: `${ink}/pieces/black-K.png` }
      },
      moveSprite: `${ink}/effects/move-effect.png`,
      captureSprite: `${ink}/effects/capture-effect.png`,
      moveSound: `${ink}/audio/move.ogg`,
      captureSound: `${ink}/audio/capture.ogg`,
      checkSound: `${ink}/audio/check-win.ogg`,
      frameImage: `${ink}/board/board-frame.png`,
      avatarFrame: `${ink}/panel/avatar-frame.png`
    })
    expect(parsed.preset).toBe('thuy-mac')
    expect(parsed.pieces?.red?.K).toBe(`${ink}/pieces/red-K.png`)
    expect(parsed.checkSound).toBe(`${ink}/audio/check-win.ogg`)
  })

  it('rejects traversal, unknown piece keys and non-audio sound paths', () => {
    expect(skinTheme.safeParse({ boardImage: '/skins/thuy-mac/../secret.png' }).success).toBe(false)
    expect(skinTheme.safeParse({ pieces: { red: { Q: `${ink}/pieces/red-K.png` } } }).success).toBe(false)
    expect(skinTheme.safeParse({ moveSound: `${ink}/audio/move.png` }).success).toBe(false)
    expect(skinTheme.safeParse({ moveSound: 'https://example.com/move.ogg' }).success).toBe(false)
  })
})
