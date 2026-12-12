import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, type PropsWithChildren } from 'react'

let lockedModals = 0
function lockScroll() {
  lockedModals += 1
  if (lockedModals !== 1 || typeof document === 'undefined') return
  const root = document.documentElement
  const gutter = window.innerWidth - root.clientWidth
  root.style.setProperty('--scrollbar-compensation', `${Math.max(0, gutter)}px`)
  root.dataset.scrollLock = 'true'
}
function unlockScroll() {
  lockedModals = Math.max(0, lockedModals - 1)
  if (lockedModals !== 0 || typeof document === 'undefined') return
  const root = document.documentElement
  delete root.dataset.scrollLock
  root.style.removeProperty('--scrollbar-compensation')
}
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
  className = ''
}: PropsWithChildren<{
  open: boolean
  onClose: () => void
  title: string
  description?: string
  wide?: boolean
  className?: string
}>) {
  const dialog = useRef<HTMLDialogElement>(null),
    titleId = useId(),
    descriptionId = useId()
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element || !open) return
    const previous = document.activeElement as HTMLElement | null
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    lockScroll()
    return () => {
      if (element.close) element.close()
      else element.removeAttribute('open')
      unlockScroll()
      previous?.focus({ preventScroll: true })
    }
  }, [open])
  if (!open) return null
  return (
    <dialog
      ref={dialog}
      className={`modal ${wide ? 'wide' : ''} ${className}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const elements = [...event.currentTarget.querySelectorAll<HTMLElement>(
          'a[href], button, input, select, textarea, [tabindex]'
        )].filter(element => element.tabIndex >= 0 && !element.matches(':disabled, [aria-disabled="true"]') && element.getClientRects().length > 0)
        const first = elements[0], last = elements.at(-1)
        if (!first || !last) { event.preventDefault(); return }
        const active = document.activeElement
        if (event.shiftKey && (active === first || active === event.currentTarget)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && (active === last || active === event.currentTarget)) {
          event.preventDefault()
          first.focus()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const box = event.currentTarget.getBoundingClientRect()
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            onClose()
        }
      }}
    >
      <header className="modal-heading">
        <div>
          <h2 id={titleId}>{title}</h2>
          {description && <p id={descriptionId}>{description}</p>}
        </div>
        <button className="icon-button" aria-label="Đóng hộp thoại" type="button" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  )
}
