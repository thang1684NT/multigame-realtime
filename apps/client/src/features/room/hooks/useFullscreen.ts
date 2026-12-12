import { useEffect, useRef, useState } from 'react'

export function useFullscreen() {
  const ref = useRef<HTMLElement>(null)
  const [active, setActive] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    const sync = () => setActive(document.fullscreenElement === ref.current)
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.fullscreenElement !== ref.current || document.querySelector('dialog[open]')) return
      event.preventDefault()
      void document.exitFullscreen().catch(() => setError('Không thoát được toàn màn hình. Vui lòng thử lại.'))
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', escape)
      if (document.fullscreenElement === ref.current) void document.exitFullscreen().catch(() => {})
    }
  }, [])
  const toggle = async () => {
    setError('')
    try {
      if (document.fullscreenElement === ref.current) await document.exitFullscreen()
      else if (ref.current?.requestFullscreen) await ref.current.requestFullscreen()
      else setError('Trình duyệt chưa hỗ trợ toàn màn hình.')
    } catch { setError('Không mở được toàn màn hình. Vui lòng thử lại.') }
  }
  return { ref, active, toggle, error }
}
