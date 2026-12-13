import type { XuLedger, XuWalletView } from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAppStore } from '../../stores/app.store'

export const XU_STAKE_PRESETS = [200, 500, 1000, 1500, 2000]
export const XU_MIN_STAKE = 200
export const XU_MAX_STAKE = 20000
export const XU_PER_VANG = 1000

export function useXuWallet() {
  const account = useAppStore(state => state.account)
  return useApiQuery<XuWalletView>('xu-wallet', '/xu/wallet', Boolean(account))
}

export function useXuLedger() {
  const account = useAppStore(state => state.account)
  return useApiQuery<XuLedger>('my-xu-ledger', '/xu/ledger?pageSize=20', Boolean(account && !account.isGuest))
}

type XuRoomLike = {
  game: string
  settings?: { mode?: string; xuStake?: number; xuAcceptedBy?: string[] }
  players: Array<{ isBot?: boolean; accountId?: string }>
}

/** Mirrors the server gate: casual PvP in CARO/CHESS/XIANGQI needs both players escrowed. */
export function xuStakeNeeded(room: XuRoomLike): boolean {
  return ['CARO', 'CHESS', 'XIANGQI'].includes(room.game)
    && room.settings?.mode !== 'RANKED'
    && (room.settings?.xuStake ?? 0) > 0
    && room.players.length === 2
    && !room.players.some(player => player.isBot)
}

export function xuBothAccepted(room: XuRoomLike): boolean {
  if (!xuStakeNeeded(room)) return true
  const accepted = room.settings?.xuAcceptedBy ?? []
  return room.players.every(player => player.accountId !== undefined && accepted.includes(player.accountId))
}

/** Invalidates every Xu/wallet surface after an exchange, claim or purchase. */
export function xuInvalidationKeys() {
  return ['xu-wallet', 'my-xu-ledger', 'cosmetics-inventory', 'my-wallet-ledger']
}
