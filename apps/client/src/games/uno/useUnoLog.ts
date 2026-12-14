import { useEffect, useRef, useState } from 'react'
import type { UnoCard, UnoColor, UnoPublicState } from '@multigame/contracts/uno'
import { colorLabel, unoCardLabel } from './skin'

export type UnoLogType = 'play' | 'draw' | 'pass' | 'callUno' | 'timeout' | 'unoPenalty' | 'finish'

export type UnoLogEntry = {
  key: string
  at: number
  type: UnoLogType
  socketId: string
  nickname: string
  card?: UnoCard | null
  chosenColor?: UnoColor | null
  finishReason?: string
}

export function finishText(reason?: string) {
  if (reason === 'LEFT_ROOM') return 'Chỉ còn một người chơi vì đối thủ đã rời phòng.'
  if (reason === 'DISCONNECT') return 'Chỉ còn một người chơi vì đối thủ mất kết nối.'
  return null
}

/**
 * Builds a session feed of table events, including the face of every played
 * card (captured from `discardTop` at the moment the action arrives).
 */
export function useUnoLog(state: UnoPublicState | null | undefined, players: Array<{ socketId: string; nickname: string }>, finishReason?: string) {
  const [entries, setEntries] = useState<UnoLogEntry[]>([])
  const seen = useRef('')
  const startsAt = useRef<number | null>(null)
  const finished = useRef<string | null>(null)

  useEffect(() => {
    if (!state) {
      seen.current = ''
      startsAt.current = null
      finished.current = null
      setEntries([])
      return
    }
    if (startsAt.current !== null && startsAt.current !== state.startsAt) {
      seen.current = ''
      finished.current = null
      setEntries([])
    }
    startsAt.current = state.startsAt
    const nameOf = (socketId: string) => players.find(player => player.socketId === socketId)?.nickname ?? state.seats.find(seat => seat.socketId === socketId)?.nickname ?? 'Người chơi'
    const action = state.lastAction
    if (action) {
      const key = `${action.at}:${action.type}:${action.cardId ?? ''}:${state.turnCount}`
      if (seen.current !== key) {
        seen.current = key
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
    if (state.winnerSocketId && finished.current === null) {
      finished.current = `finish:${state.startsAt}`
      const key = finished.current
      setEntries(current => [...current, {
        key,
        at: Date.now(),
        type: 'finish' as const,
        socketId: state.winnerSocketId!,
        nickname: nameOf(state.winnerSocketId!),
        finishReason
      }].slice(-40))
    }
  }, [state, players, finishReason])

  return entries
}

export function unoLogText(entry: UnoLogEntry): string {
  switch (entry.type) {
    case 'play':
      return `${entry.nickname} đánh ${entry.card ? unoCardLabel(entry.card) : 'bài'}${entry.chosenColor ? ` · chọn ${colorLabel(entry.chosenColor)}` : ''}`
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
    case 'finish': {
      const reason = finishText(entry.finishReason)
      return `${entry.nickname} thắng ván${reason ? `. ${reason}` : ''}`
    }
  }
}
