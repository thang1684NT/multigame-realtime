import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'

/** Daily views share the Vietnam calendar even when the browser is in another time zone. */
export function useVietnamDayRefresh() {
  const client = useQueryClient()
  useEffect(() => {
    const day = 86_400_000
    let timer: number
    function schedule() {
      const remaining = day - (Date.now() + 7 * 3_600_000) % day
      timer = window.setTimeout(() => {
        for (const key of ['xu-missions', 'xu-wallet', 'progress']) {
          void client.invalidateQueries({ queryKey: [key] })
        }
        schedule()
      }, remaining + 1000)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [client])
}
