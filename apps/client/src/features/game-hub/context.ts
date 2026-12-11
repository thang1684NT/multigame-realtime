import { createContext, useContext } from 'react'

/**
 * `true` when the app shell already renders the hub tabs in the main header,
 * so the page itself should not render a second tab bar.
 */
export const GameHubTabsContext = createContext(false)

export const useTabsInHeader = () => useContext(GameHubTabsContext)
