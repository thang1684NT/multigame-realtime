import { createContext, useContext } from 'react'

export const BoardViewContext = createContext<string | null>(null)
export const useBoardView = () => useContext(BoardViewContext)
