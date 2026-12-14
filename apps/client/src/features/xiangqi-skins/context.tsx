import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import { useViewLoadout } from '../cosmetics/hooks/useCosmetics'
import { EMPTY_XIANGQI_SKIN, resolveXiangqiSkin, type XiangqiSkin } from './resolve'

const XiangqiSkinContext = createContext<XiangqiSkin>(EMPTY_XIANGQI_SKIN)

export function XiangqiSkinProvider({ skin, children }: { skin: XiangqiSkin; children: ReactNode }) {
  return <XiangqiSkinContext.Provider value={skin}>{children}</XiangqiSkinContext.Provider>
}

export function useXiangqiSkin() {
  return useContext(XiangqiSkinContext)
}

/**
 * Resolves the xiangqi appearance for the board currently being watched.
 * During a live match the viewer uses their own inventory; spectators follow
 * BoardViewContext (red, black or personal) without touching game payloads.
 */
export function useXiangqiCosmetics(): { skin: XiangqiSkin; loadout: SkinLoadout } {
  const loadout = useViewLoadout()
  const skin = useMemo(() => resolveXiangqiSkin(loadout), [loadout])
  return { skin, loadout }
}
