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
  wide = false
}: PropsWithChildren<{
  open: boolean
  onClose: () => void
  title: string
  description?: string
  wide?: boolean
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
      className={`modal ${wide ? 'wide' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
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
