import { useEffect, type CSSProperties } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useBoardView } from '../../room/context/BoardViewContext'
import type { PlayerInfo } from '@multigame/contracts'
import type { SkinInventory, SkinLoadout, SkinItem } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAppStore } from '../../../stores/app.store'
import { platformApi } from '../../../services/api'
import { mediaUrl } from '../../../utils/media'
import { useCosmeticSound } from '../store'
import { resolveSkinEffects } from '../runtime/registry'

export function useInventory(game?: 'CHESS' | 'XIANGQI' | 'UNO') {
  const account = useAppStore(state => state.account)
  return useApiQuery<SkinInventory>(
    'cosmetics-inventory',
    game ? `/cosmetics/inventory?game=${game}` : '/cosmetics/inventory',
    Boolean(account && !account.isGuest)
  )
}
export function gameOfSkinCategory(category: string): 'CHESS' | 'XIANGQI' | 'UNO' {
  if (category.startsWith('UNO_')) return 'UNO'
  return category.startsWith('XQ_') ? 'XIANGQI' : 'CHESS'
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

export function useViewLoadout() {
  const inventory = useInventory()
  const view = useBoardView(), room = useAppStore(state => state.room)
  const game = room?.game === 'XIANGQI' ? 'XIANGQI' : room?.game === 'CHESS' ? 'CHESS' : room?.game === 'UNO' ? 'UNO' : undefined
  const player = room?.players.find(player => player.socketId === view)
  const appearance = useQuery({ queryKey: ['cosmetics-appearance', player?.accountId, game], enabled: Boolean(view && player?.accountId),
    queryFn: ({ signal }) => platformApi<Appearance>('/cosmetics/appearance/' + player!.accountId + (game ? `?game=${game}` : ''), undefined, 'GET', signal), staleTime: 60000 })
  const equipped = view ? appearance.data?.equipped ?? {} : inventory.data?.equipped ?? {}
  return equipped
}

export function useBoardCosmetics() {
  const equipped = useViewLoadout(), setPreset = useCosmeticSound(state => state.setPreset)
  const sound = equipped.SOUND?.theme.sound ?? 'classic'
  useEffect(() => { setPreset(sound); return () => setPreset('classic') }, [sound, setPreset])
  return { className: appearanceClasses(equipped), style: appearanceStyle(equipped), effects: resolveSkinEffects(equipped) }
}

type Appearance = { equipped: SkinLoadout; avatarPath: string | null; username: string | null }
export function playerAppearanceQuery(id: string) {
  return {
    queryKey: ['cosmetics-appearance', id],
    queryFn: ({ signal }: { signal: AbortSignal }) => platformApi<Appearance>('/cosmetics/appearance/' + id, undefined, 'GET', signal),
    staleTime: 60000
  }
}

export function usePlayerCosmetics(players: PlayerInfo[]) {
  const inventory = useInventory()
  const ready = useAppStore(state => state.sessionReady)
  const view = useBoardView()
  const ids = [...new Set(players.flatMap(player => player.accountId ? [player.accountId] : []))]
  const queries = useQueries({ queries: ids.map(id => ({ ...playerAppearanceQuery(id), enabled: ready })) })
  const roomGame = useAppStore(state => state.room?.game)
  const frameOf = (equipped: SkinLoadout | undefined) => roomGame === 'XIANGQI'
    ? equipped?.XQ_PLAYER_FRAME ?? equipped?.PLAYER_FRAME
    : equipped?.PLAYER_FRAME ?? equipped?.XQ_PLAYER_FRAME
  return {
    frame: view ? frameOf(queries[ids.indexOf(players.find(player => player.socketId === view)?.accountId ?? '')]?.data?.equipped) : frameOf(inventory.data?.equipped),
    players: Object.fromEntries(ids.map((id, index) => [id, { avatarPath: queries[index].data?.avatarPath ?? null, username: queries[index].data?.username ?? null }])) as Record<string, { avatarPath: string | null; username: string | null } | undefined>
  }
}

export function singlePreview(item: SkinItem, current: SkinLoadout = {}) {
  return { ...current, [item.category]: item }
}
