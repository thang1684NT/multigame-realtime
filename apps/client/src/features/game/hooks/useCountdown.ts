import { useEffect, useState } from 'react'

export function useCountdown(startsAt?: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    if (!startsAt || startsAt <= Date.now()) return
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= startsAt) clearInterval(timer)
    }, 50)
    return () => clearInterval(timer)
  }, [startsAt])
  return Math.max(0, Math.ceil(((startsAt ?? 0) - now) / 1000))
}
