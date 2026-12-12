import { useEffect, useRef, useState } from 'react'

export function useFullscreen() {
  const ref = useRef<HTMLElement>(null)
  const [nativeActive, setNativeActive] = useState(false), [expanded, setExpanded] = useState(false), [error, setError] = useState('')
  const expandedRef = useRef(false)
  expandedRef.current = expanded
  useEffect(() => {
    const element = ref.current
    const sync = () => {
      const own = Boolean(ref.current && document.fullscreenElement === ref.current)
      setNativeActive(own)
      if (own) setExpanded(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return
      if (expandedRef.current) { event.preventDefault(); setExpanded(false); return }
      if (document.fullscreenElement !== ref.current) return
      event.preventDefault()
      void document.exitFullscreen().catch(() => setError('Không thoát được toàn màn hình. Vui lòng thử lại.'))
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', escape)
      if (element && document.fullscreenElement === element) void document.exitFullscreen().catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (!expanded) return
    const previous = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = previous }
  }, [expanded])
  const toggle = async () => {
    setError('')
    try {
      if (document.fullscreenElement === ref.current) await document.exitFullscreen()
      else if (expandedRef.current) setExpanded(false)
      else {
        try {
          if (!ref.current?.requestFullscreen) { setExpanded(true); return }
          await ref.current.requestFullscreen()
        } catch { setExpanded(true) }
      }
    } catch { setError('Không thoát được toàn màn hình. Vui lòng thử lại.') }
  }
  return { ref, active: nativeActive || expanded, toggle, error }
}
