import { Coins } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAppStore } from '../../../stores/app.store'
import { useInventory } from '../../cosmetics/hooks/useCosmetics'
import { formatCompactCoins, useXuWallet } from '../hooks'

/** Header balance chips: Vang (top-up coin) and Xu (casual-play coin), always visible when signed in. */
export function HeaderWalletChips() {
  const account = useAppStore(state => state.account)
  const inventory = useInventory()
  const xuWallet = useXuWallet()
  if (!account) return null
  const vang = inventory.data?.balance ?? 0
  const xu = xuWallet.data?.balance ?? 0
  return (
    <Link
      className="header-wallet-chips"
      to="/wallet"
      aria-label={`Ví của bạn: ${vang} Vàng, ${xu} Xu. Mở ví`}
      title={`Vàng: ${vang} · Xu: ${xu}`}
    >
      <span className="chip-vang"><Coins size={14} /><strong>{formatCompactCoins(vang)}</strong><em>Vàng</em></span>
      <span className="chip-xu"><Coins size={14} /><strong>{formatCompactCoins(xu)}</strong><em>Xu</em></span>
    </Link>
  )
}
