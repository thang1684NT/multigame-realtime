import { ArrowRight, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAppStore } from '../../../stores/app.store'
import PublicRoomList from '../../lobby/components/PublicRoomList'
import { useLobbyStore } from '../../lobby/stores/lobby.store'

export function RoomsMenu() {
  const [open, setOpen] = useState(false),
    rooms = useAppStore((state) => state.rooms),
    connected = useAppStore((state) => state.connected),
    connectionError = useAppStore((state) => state.connectionError),
    setDialog = useLobbyStore((state) => state.setDialog),
    pathname = useLocation().pathname,
    trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null)

  const casualRooms = rooms.filter((room) => room.mode !== 'RANKED')

  useEffect(() => {
    if (!open) return
    const closeMenu = () => {
      setOpen(false)
      trigger.current?.focus()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeMenu()
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (panel.current?.contains(target) || trigger.current?.contains(target)) return
      closeMenu()
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  const openJoin = (code: string, password?: boolean) => {
    setOpen(false)
    trigger.current?.focus()
    setDialog({ kind: 'join', code, password })
  }
  const openCreate = () => {
    setOpen(false)
    trigger.current?.focus()
    setDialog({ kind: 'create', game: 'CHESS' })
  }

  return (
    <div className="rooms-nav">
      <button
        ref={trigger}
        type="button"
        className={`rooms-nav-trigger ${pathname === '/rooms' ? 'active' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="rooms-menu-panel"
        onClick={() => setOpen((value) => !value)}
      >
        Phòng
        {casualRooms.length > 0 && <span className="nav-count">{casualRooms.length}</span>}
      </button>
      {open && (
        <>
          <button
            type="button"
            className="rooms-menu-scrim"
            aria-label="Đóng danh sách phòng"
            onClick={() => {
              setOpen(false)
              trigger.current?.focus()
            }}
          />
          <div
            ref={panel}
            id="rooms-menu-panel"
            className="rooms-menu"
            role="dialog"
            aria-label="Phòng giải trí đang mở"
          >
            <header className="rooms-menu-heading">
              <div>
                <strong>Phòng giải trí đang mở</strong>
                <small>{casualRooms.length} phòng đang chờ</small>
              </div>
              <button
                type="button"
                className="icon-button"
                data-autofocus
                aria-label="Đóng danh sách phòng"
                onClick={() => {
                  setOpen(false)
                  trigger.current?.focus()
                }}
              >
                <X size={18} />
              </button>
            </header>
            <div className="rooms-menu-list">
              <PublicRoomList
                rooms={casualRooms}
                connected={connected}
                connectionError={connectionError}
                limit={5}
                emptyMessage="Chưa có phòng đang mở."
                onJoinRoom={openJoin}
                onCreate={openCreate}
              />
            </div>
            <Link className="rooms-menu-footer" to="/rooms" onClick={() => setOpen(false)}>
              Xem tất cả phòng <ArrowRight size={16} />
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
