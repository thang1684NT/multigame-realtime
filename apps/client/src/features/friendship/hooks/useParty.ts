import { useCallback, useEffect, useRef, useState } from 'react'
import { platformApi } from '../../../services/api'

export type Party = {
  code: string
  hostId: string
  players?: Array<{ id: string; displayName: string }>
}

function messageOf(failure: unknown) {
  return failure instanceof Error ? failure.message : 'Không xử lý được tổ đội.'
}

export function useParty(enabled = true) {
  const [party, setParty] = useState<Party | null>(null),
    [loading, setLoading] = useState(enabled),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const refresh = useCallback(async () => {
    const value = await platformApi<Party | null>('/parties/mine')
    if (mounted.current) setParty(value)
    try {
      if (value) sessionStorage.setItem('multigame-party-code', value.code)
      else sessionStorage.removeItem('multigame-party-code')
    } catch {
      /* Optional browser storage. */
    }
    return value
  }, [])

  useEffect(() => {
    if (!enabled) {
      setParty(null)
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    void refresh()
      .catch((failure) => {
        if (active) setError(messageOf(failure))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [enabled, refresh])

  const run = async (action?: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      if (action) await action()
      await refresh()
      return true
    } catch (failure) {
      setError(messageOf(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const create = () => run(() => platformApi('/parties', {}, 'POST'))
  const join = (code: string) =>
    run(() => platformApi('/parties/' + code.trim().toUpperCase() + '/join', {}, 'POST'))
  const leave = () =>
    run(async () => {
      if (!party) return
      await platformApi('/parties/' + party.code, undefined, 'DELETE')
      setParty(null)
      try {
        sessionStorage.removeItem('multigame-party-code')
      } catch {
        /* Optional browser storage. */
      }
    })

  return { party, loading, busy, error, refresh: () => run(), create, join, leave }
}
