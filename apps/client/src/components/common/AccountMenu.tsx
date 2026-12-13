import {
  ChevronDown,
  History,
  LayoutTemplate,
  LogIn,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  UserRound
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAppStore } from '../../stores/app.store'
import { Avatar } from './Avatar'

export function AccountMenu() {
  const account = useAppStore((state) => state.account),
    [open, setOpen] = useState(false),
    root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div
      className="account-menu"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          trigger.current?.focus()
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault()
          const items = Array.from(
            root.current?.querySelectorAll<HTMLAnchorElement>('.account-dropdown a') ?? []
          )
          if (!open) {
            setOpen(true)
            requestAnimationFrame(() =>
              root.current?.querySelector<HTMLAnchorElement>('.account-dropdown a')?.focus()
            )
            return
          }
          const index = items.indexOf(document.activeElement as HTMLAnchorElement)
          items[
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? items.length - 1
                : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
          ]?.focus()
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-label="Mở menu tài khoản"
        aria-expanded={open}
        aria-controls="account-dropdown"
        onClick={() => setOpen(!open)}
      >
        <Avatar name={account?.displayName ?? 'M'} src={account?.avatarUrl} />
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="account-dropdown" id="account-dropdown">
          <div className="account-dropdown-profile">
            <Avatar name={account?.displayName ?? 'M'} src={account?.avatarUrl} />
            <div>
              <strong>{account?.displayName ?? 'Phiên khách'}</strong>
              <small>{account?.isGuest ? 'Cùng chơi ngay hôm nay' : '@' + account?.username}</small>
            </div>
          </div>
          <nav aria-label="Tài khoản">
            <Link to="/shop"><ShoppingBag size={18} /><span>Cửa hàng skin</span></Link>
            <Link to="/wallet"><ShoppingBag size={18} /><span>Ví Vàng</span></Link>
            <Link to={account?.isGuest ? '/login' : '/profile'}>
              {account?.isGuest ? <LogIn size={18} /> : <UserRound size={18} />}
              <span>{account?.isGuest ? 'Đăng nhập / Đăng ký' : 'Hồ sơ của bạn'}</span>
            </Link>
            <Link to="/history">
              <History size={18} />
              <span>Lịch sử trận</span>
            </Link>
            <Link to="/templates">
              <LayoutTemplate size={18} />
              <span>Mẫu phòng</span>
            </Link>
            {!account?.isGuest && (
              <Link to="/profile">
                <Settings2 size={18} />
                <span>Cài đặt tài khoản</span>
              </Link>
            )}
            {['ADMIN', 'MODERATOR'].includes(account?.role ?? '') && (
              <Link to="/admin">
                <ShieldCheck size={18} />
                <span>Quản trị</span>
              </Link>
            )}
          </nav>
          <p className="account-dropdown-note">
            <span className="pulse-dot" />
            {account?.isGuest ? 'Đang chơi với tư cách khách' : 'Sẵn sàng cho ván mới'}
          </p>
        </div>
      )}
    </div>
  )
}
