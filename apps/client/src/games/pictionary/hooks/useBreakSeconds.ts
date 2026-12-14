import { useEffect, useState } from 'react'

const secondsUntil = (startsAt?: string) =>
  startsAt ? Math.max(0, Math.ceil((Date.parse(startsAt) - Date.now()) / 1000)) : 0

/** Whole seconds left in the break before a round opens; 0 once drawing and guessing are allowed. */
export function useBreakSeconds(startsAt?: string) {
  const [, rerender] = useState(0)
  useEffect(() => {
    if (!secondsUntil(startsAt)) return
    const timer = window.setInterval(() => {
      rerender((count) => count + 1)
      if (!secondsUntil(startsAt)) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [startsAt])
  return secondsUntil(startsAt)
}
