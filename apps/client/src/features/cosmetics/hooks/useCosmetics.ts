import { useEffect, type CSSProperties } from 'react'
import { useQueries } from '@tanstack/react-query'
import type { PlayerInfo } from '@multigame/contracts'
import type { SkinInventory, SkinLoadout, SkinItem } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAppStore } from '../../../stores/app.store'
import { platformApi } from '../../../services/api'
import { mediaUrl } from '../../../utils/media'
import { useCosmeticSound } from '../store'
import { resolveSkinEffects } from '../runtime/registry'

export function useInventory() {
  const account = useAppStore(state => state.account)
  return useApiQuery<SkinInventory>('cosmetics-inventory', '/cosmetics/inventory', Boolean(account && !account.isGuest))
}

export function appearanceStyle(equipped: SkinLoadout = {}): CSSProperties {
  const board = equipped.BOARD?.theme, pieces = equipped.PIECES?.theme, frame = equipped.BOARD_FRAME?.theme
  const variables: Record<string, string | undefined> = {
    '--chess-square-light': board?.boardLight, '--chess-square-dark': board?.boardDark,
    '--skin-accent': board?.accent ?? frame?.accent, '--chess-frame': frame?.frame,
    '--ivory-fill': pieces?.whiteFill, '--ivory-shade': pieces?.whiteShade,
    '--obsidian-fill': pieces?.blackFill, '--obsidian-shade': pieces?.blackShade,
    '--skin-background': board?.backgroundImage ? `url("${mediaUrl(board.backgroundImage)}")` : undefined,
    '--skin-board-texture': board?.boardTexture ? `url("${mediaUrl(board.boardTexture)}")` : undefined,
    '--skin-frame-image': frame?.frameImage ? `url("${mediaUrl(frame.frameImage)}")` : undefined,
    '--skin-frame-accent': frame?.accent
  }
  return Object.fromEntries(Object.entries(variables).filter(([, value]) => value !== undefined)) as CSSProperties
}

export function appearanceClasses(equipped: SkinLoadout = {}) {
  return [equipped.BOARD && 'has-board-skin', equipped.BOARD?.theme.boardTexture && 'has-board-texture', equipped.BOARD_FRAME && 'has-board-frame',
    equipped.PIECES && 'has-piece-skin', equipped.MOVE_EFFECT && `skin-move-${equipped.MOVE_EFFECT.theme.preset ?? 'classic'}`,
    equipped.CAPTURE_EFFECT && `skin-capture-${equipped.CAPTURE_EFFECT.theme.preset ?? 'classic'}`].filter(Boolean).join(' ')
}

export function useBoardCosmetics() {
  const inventory = useInventory(), setPreset = useCosmeticSound(state => state.setPreset)
  const sound = inventory.data?.equipped.SOUND?.theme.sound ?? 'classic'
  useEffect(() => { setPreset(sound); return () => setPreset('classic') }, [sound, setPreset])
  const equipped = inventory.data?.equipped ?? {}
  return { className: appearanceClasses(equipped), style: appearanceStyle(equipped), effects: resolveSkinEffects(equipped) }
}

type Appearance = { equipped: SkinLoadout; avatarPath: string | null }
export function usePlayerCosmetics(players: PlayerInfo[]) {
  const inventory = useInventory()
  const ids = [...new Set(players.flatMap(player => player.accountId ? [player.accountId] : []))]
  const queries = useQueries({ queries: ids.map(id => ({
    queryKey: ['cosmetics-appearance', id], queryFn: ({ signal }: { signal: AbortSignal }) => platformApi<Appearance>('/cosmetics/appearance/' + id, undefined, 'GET', signal), staleTime: 60000
  })) })
  return {
    // The viewer's frame decorates both cards, including bots. Other players' skins never affect this view.
    frame: inventory.data?.equipped.PLAYER_FRAME,
    players: Object.fromEntries(ids.map((id, index) => [id, { avatarPath: queries[index].data?.avatarPath ?? null }])) as Record<string, { avatarPath: string | null } | undefined>
  }
}

export function singlePreview(item: SkinItem, current: SkinLoadout = {}) {
  return { ...current, [item.category]: item }
}
