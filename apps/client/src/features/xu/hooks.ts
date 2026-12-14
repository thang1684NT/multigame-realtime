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

export function useXuLedger(pageSize = 20) {
  const account = useAppStore(state => state.account)
  return useApiQuery<XuLedger>(['my-xu-ledger', pageSize], `/xu/ledger?pageSize=${pageSize}`, Boolean(account && !account.isGuest))
}

type XuRoomLike = {
  game: string
  settings?: { mode?: string; xuStake?: number; xuAcceptedBy?: string[]; botPractice?: boolean }
  players: Array<{ isBot?: boolean; accountId?: string }>
}

/** Mirrors the server gate: casual CARO/CHESS/XIANGQI (except explicit bot-practice) needs the human side(s) escrowed. */
export function xuStakeNeeded(room: XuRoomLike): boolean {
  const humans = room.players.filter(player => !player.isBot)
  return ['CARO', 'CHESS', 'XIANGQI'].includes(room.game)
    && room.settings?.mode !== 'RANKED'
    && room.settings?.botPractice !== true
    && (room.settings?.xuStake ?? 0) > 0
    && room.players.length === 2
    && humans.length >= 1
    && humans.every(player => player.accountId !== undefined)
}

export function xuBothAccepted(room: XuRoomLike): boolean {
  if (!xuStakeNeeded(room)) return true
  const accepted = room.settings?.xuAcceptedBy ?? []
  return room.players.filter(player => !player.isBot).every(player => accepted.includes(player.accountId!))
}

/** Compact money display: below 1000 write the full number, from 1000 up use K (10000 -> "10K", 1500 -> "1,5K"). */
export function formatCompactCoins(value: number): string {
  const n = Math.round(value)
  if (Math.abs(n) < 1000) return String(n)
  const k = n / 1000
  const text = Number.isInteger(k) ? String(k) : k.toFixed(1).replace('.', ',')
  return `${text}K`
}

/** Invalidates every Xu/wallet surface after an exchange, claim or purchase. */
export function xuInvalidationKeys() {
  return ['xu-wallet', 'my-xu-ledger', 'cosmetics-inventory', 'my-wallet-ledger']
}
