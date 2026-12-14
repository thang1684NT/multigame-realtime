import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import type { UnoCard } from '@multigame/contracts/uno'
import {
  DEFAULT_UNO_SKIN,
  NEON_UNO_SKIN,
  isPlayableUno,
  resolveUnoSkin,
  unoCardLabel,
  unoFacePath
} from '../src/games/uno/skin'
import { UnoRankBadge, UnoRankGuide } from '../src/games/uno/UnoRank'
import { handFanGeometry } from '../src/games/uno/UnoCard'

const neonLoadout = {
  UNO_TABLE: {
    id: 't', category: 'UNO_TABLE', name: 'Bàn Neon Party', slug: 'mot-neon-table',
    theme: { preset: 'uno-neon', unoTableLandscape: '/skins/uno/neon/table/table-landscape.webp', unoTablePortrait: '/skins/uno/neon/table/table-portrait.webp' }
  },
  UNO_CARDS: {
    id: 'c', category: 'UNO_CARDS', name: 'Bộ bài Neon Party', slug: 'mot-neon-cards',
    theme: { preset: 'uno-neon', unoCardBack: '/skins/uno/neon/cards/card-back-neon.webp' }
  },
  UNO_UI: {
    id: 'u', category: 'UNO_UI', name: 'Giao diện Neon Party', slug: 'mot-neon-ui',
    theme: { preset: 'uno-neon', unoUiBase: '/skins/uno/neon' }
  }
} as unknown as SkinLoadout

const card = (overrides: Partial<UnoCard>): UnoCard => ({
  id: 'x', color: 'RED', type: 'NUMBER', value: 7, ...overrides
})

describe('UNO skin resolution', () => {
  it('falls back to the default skin with no loadout', () => {
    expect(resolveUnoSkin(undefined)).toEqual(DEFAULT_UNO_SKIN)
    expect(resolveUnoSkin({})).toEqual(DEFAULT_UNO_SKIN)
    expect(resolveUnoSkin({ BOARD: { theme: { preset: 'sakura' } } } as unknown as SkinLoadout)).toEqual(DEFAULT_UNO_SKIN)
  })

  it('applies the Neon Party preset and per-slot overrides, sharing the default faces', () => {
    const skin = resolveUnoSkin(neonLoadout)
    expect(skin.id).toBe('mot-neon-party')
    expect(skin.cardBack).toContain('/skins/uno/neon/cards/card-back-neon.webp')
    expect(skin.tableLandscape).toContain('/skins/uno/neon/table/')
    expect(skin.ui.btnMot).toBe('/skins/uno/neon/ui/btn-mot.png')
    expect(skin.cardFacesBase).toBe(DEFAULT_UNO_SKIN.cardFacesBase)
    expect(skin.sfx.motCall).toContain('/skins/uno/default/sfx/')
  })

  it('maps every card kind to its face image', () => {
    expect(unoFacePath(DEFAULT_UNO_SKIN, card({ color: 'BLUE', value: 9 }))).toBe('/skins/uno/default/cards/blue-9.webp')
    expect(unoFacePath(DEFAULT_UNO_SKIN, card({ color: 'GREEN', type: 'SKIP', value: null }))).toBe('/skins/uno/default/cards/green-skip.webp')
    expect(unoFacePath(DEFAULT_UNO_SKIN, card({ color: 'YELLOW', type: 'REVERSE', value: null }))).toBe('/skins/uno/default/cards/yellow-reverse.webp')
    expect(unoFacePath(DEFAULT_UNO_SKIN, card({ color: 'RED', type: 'DRAW_TWO', value: null }))).toBe('/skins/uno/default/cards/red-draw2.webp')
    expect(unoFacePath(NEON_UNO_SKIN, card({ color: 'WILD', type: 'WILD', value: null }))).toBe('/skins/uno/default/cards/wild.webp')
    expect(unoFacePath(NEON_UNO_SKIN, card({ color: 'WILD', type: 'WILD_DRAW_FOUR', value: null }))).toBe('/skins/uno/default/cards/wild-draw4.webp')
    expect(unoCardLabel(card({ color: 'GREEN', type: 'SKIP', value: null }))).toBe('Xanh lá bỏ lượt')
  })

  it('mirrors the matching hints (color, value, action, wild)', () => {
    const top = card({ color: 'RED', value: 5 })
    expect(isPlayableUno(card({ color: 'RED', value: 2 }), top, 'RED')).toBe(true)
    expect(isPlayableUno(card({ color: 'BLUE', value: 5 }), top, 'RED')).toBe(true)
    expect(isPlayableUno(card({ color: 'BLUE', value: 2 }), top, 'RED')).toBe(false)
    expect(isPlayableUno(card({ color: 'WILD', type: 'WILD', value: null }), top, 'RED')).toBe(true)
  })
})

describe('UNO hand fan geometry', () => {
  it('keeps hand cards compact (max 64px) at any container width', () => {
    for (const containerWidth of [320, 560, 820, 1200, 1600]) {
      expect(handFanGeometry(7, containerWidth).width).toBeLessThanOrEqual(64)
      expect(handFanGeometry(1, containerWidth).width).toBeLessThanOrEqual(64)
    }
  })

  it('always fits the fan inside the container, even with many cards', () => {
    for (const total of [2, 7, 15, 30]) {
      const geometry = handFanGeometry(total, 560)
      const fanWidth = geometry.width + geometry.step * (total - 1)
      expect(fanWidth).toBeLessThanOrEqual(560 * 0.98 + 1)
      expect(geometry.step).toBeGreaterThan(0)
    }
  })

  it('leaves a readable strip of each overlapped card visible', () => {
    // A normal 7-card hand: the visible strip (step) must cover the top-left
    // corner rank area instead of burying the card under its neighbour.
    const geometry = handFanGeometry(7, 820)
    expect(geometry.step).toBeGreaterThanOrEqual(geometry.width * 0.6)
  })
})

describe('UNO rank badge and guide', () => {
  it('renders the tier label for boundary ratings', () => {
    render(<UnoRankBadge rating={499} />)
    expect(screen.getByText('Tân Thủ')).toBeTruthy()
    expect(screen.getByText('499 điểm')).toBeTruthy()
  })

  it('renders the legendary tier and full guide', () => {
    const { rerender } = render(<UnoRankBadge rating={2300} />)
    expect(screen.getByText('Vô Song')).toBeTruthy()
    rerender(<UnoRankGuide rating={800} />)
    expect(screen.getByText('Thiện Xạ')).toBeTruthy()
    expect(document.querySelectorAll('.uno-rank-guide .uno-rank-icon')).toHaveLength(8)
    expect(screen.getByText(/2300\+ điểm/)).toBeTruthy()
    expect(screen.getByText(/K=64/)).toBeTruthy()
  })
})
