import { useEffect, useState } from 'react'
import { Info, Megaphone, TriangleAlert, X } from 'lucide-react'
import { platformApi } from '../../services/api'
import { useAppStore } from '../../stores/app.store'

type Notices = {
  announcements: Array<{ id: string; text: string; level: 'INFO' | 'WARNING'; endsAt: string | null }>
  maintenance: { enabled: boolean; message: string }
}
const DISMISSED_KEY = 'multigame-dismissed-notices'
function readDismissed(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').slice(-50) : []
  } catch {
    return []
  }
}

/** System announcements (dismissible one by one) and the maintenance notice, pushed live over the socket. */
export function PlatformNotices() {
  const socket = useAppStore((s) => s.socket),
    [notices, setNotices] = useState<Notices | null>(null),
    [dismissed, setDismissed] = useState(readDismissed)
  useEffect(() => {
    let cancelled = false
    platformApi<Notices>('/notices')
      .then((n) => !cancelled && setNotices(n))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    if (!socket) return
    const update = (n: Notices) => setNotices(n)
    socket.on('platform:notices', update)
    return () => {
      socket.off('platform:notices', update)
    }
  }, [socket])
  if (!notices) return null
  const visible = notices.announcements.filter((a) => !dismissed.includes(a.id))
  if (!visible.length && !notices.maintenance.enabled) return null
  const dismiss = (id: string) => {
    const next = [...dismissed, id].slice(-50)
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next))
    } catch {
      /* Optional storage. */
    }
  }
  return (
    <div className="platform-notices" aria-label="Thông báo hệ thống">
      {notices.maintenance.enabled && (
        <div className="platform-notice maintenance" role="status">
          <TriangleAlert size={17} aria-hidden="true" />
          <p>{notices.maintenance.message}</p>
        </div>
      )}
      {visible.map((a) => (
        <div key={a.id} className={'platform-notice ' + (a.level === 'WARNING' ? 'warning' : 'info')} role="status">
          {a.level === 'WARNING' ? <Megaphone size={17} aria-hidden="true" /> : <Info size={17} aria-hidden="true" />}
          <p>{a.text}</p>
          <button type="button" className="icon-button" aria-label="Ẩn thông báo này" onClick={() => dismiss(a.id)}>
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}
