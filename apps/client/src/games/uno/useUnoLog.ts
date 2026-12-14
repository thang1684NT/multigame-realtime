import { useEffect, useRef, useState } from 'react'
import type { UnoCard, UnoColor, UnoPublicState } from '@multigame/contracts/uno'

export type UnoLogType = 'play' | 'draw' | 'pass' | 'callUno' | 'timeout' | 'unoPenalty' | 'finish'

export type UnoLogEntry = {
  key: string
  at: number
  type: UnoLogType
  socketId: string
  nickname: string
  card?: UnoCard | null
  chosenColor?: UnoColor | null
}

/**
 * Builds a session feed of table events, including the face of every played
 * card (captured from `discardTop` at the moment the action arrives).
 */
export function useUnoLog(state: UnoPublicState | null | undefined, players: Array<{ socketId: string; nickname: string }>) {
  const [entries, setEntries] = useState<UnoLogEntry[]>([])
  const seen = useRef(new Set<string>())
  const startsAt = useRef<number | null>(null)
  const finished = useRef<string | null>(null)

  useEffect(() => {
    if (!state) {
      seen.current = new Set()
      startsAt.current = null
      finished.current = null
      setEntries([])
      return
    }
    if (startsAt.current !== null && startsAt.current !== state.startsAt) {
      seen.current = new Set()
      finished.current = null
      setEntries([])
    }
    startsAt.current = state.startsAt
    const nameOf = (socketId: string) => players.find(player => player.socketId === socketId)?.nickname ?? 'Người chơi'
    const action = state.lastAction
    if (action) {
      const key = `${action.at}:${action.type}:${action.socketId}`
      if (!seen.current.has(key)) {
        seen.current.add(key)
        setEntries(current => [...current, {
          key,
          at: action.at,
          type: action.type,
          socketId: action.socketId,
          nickname: nameOf(action.socketId),
          card: action.type === 'play' ? state.discardTop : null,
          chosenColor: action.chosenColor ?? null
        }].slice(-40))
      }
    }
    if (state.winnerSocketId && finished.current !== state.winnerSocketId) {
      finished.current = state.winnerSocketId
      const key = `finish:${state.startsAt}:${state.winnerSocketId}`
      setEntries(current => [...current, {
        key,
        at: Date.now(),
        type: 'finish' as const,
        socketId: state.winnerSocketId!,
        nickname: nameOf(state.winnerSocketId!)
      }].slice(-40))
    }
  }, [state, players])

  return entries
}

export function unoLogText(entry: UnoLogEntry): string {
  switch (entry.type) {
    case 'play':
      return entry.chosenColor ? `${entry.nickname} đổi màu sang ${entry.chosenColor.toLowerCase()}` : `${entry.nickname} đánh bài`
    case 'draw':
      return `${entry.nickname} rút bài`
    case 'pass':
      return `${entry.nickname} bỏ lượt`
    case 'callUno':
      return `${entry.nickname} hô MỘT!`
    case 'timeout':
      return `${entry.nickname} hết lượt`
    case 'unoPenalty':
      return `${entry.nickname} quên hô MỘT! — rút 2 lá`
    case 'finish':
      return `${entry.nickname} hết bài và thắng ván`
  }
}
