import { Check, ChevronDown } from 'lucide-react'
import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type PropsWithChildren,
  type ReactNode,
  type SelectHTMLAttributes
} from 'react'
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input ${props.className ?? ''}`} />
}
type Option = { value: string; label: ReactNode; disabled: boolean; text: string }
function readOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>(child)
    )
      return []
    if (child.type !== 'option') return readOptions(child.props.children)
    const label = child.props.children,
      text = Children.toArray(label).join('')
    return [
      {
        value: String(child.props.value ?? text),
        label,
        text,
        disabled: Boolean(child.props.disabled)
      }
    ]
  })
}
export function Select({
  children,
  className,
  id,
  value,
  defaultValue,
  disabled,
  onChange,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId(),
    listId = generated + '-options',
    options = readOptions(children)
  const [internal, setInternal] = useState(String(defaultValue ?? options[0]?.value ?? '')),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(-1)
  const selected = String(value ?? internal),
    chosen = options.find((option) => option.value === selected)
  const trigger = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLDivElement>(null),
    native = useRef<HTMLSelectElement>(null),
    measureCanvas = useRef<CanvasRenderingContext2D | null>(null),
    search = useRef({ text: '', at: 0 })
  const choose = (index: number) => {
    const option = options[index]
    if (!option || option.disabled || disabled) return
    setInternal(option.value)
    if (native.current) {
      native.current.value = option.value
      native.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
    setOpen(false)
    trigger.current?.focus()
  }
  const move = (direction: number) => {
    let next = active
    for (let step = 0; step < options.length; step++) {
      next = (next + direction + options.length) % options.length
      if (!options[next].disabled) {
        setActive(next)
        break
      }
    }
  }
  const keydown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key))
      event.preventDefault()
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      setActive(
        Math.max(
          0,
          options.findIndex((option) => option.value === selected)
        )
      )
      setOpen(true)
      return
    }
    if (open && event.key === 'ArrowDown') move(1)
    else if (open && event.key === 'ArrowUp') move(-1)
    else if (open && event.key === 'Home')
      setActive(options.findIndex((option) => !option.disabled))
    else if (open && event.key === 'End')
      setActive(options.length - 1 - [...options].reverse().findIndex((option) => !option.disabled))
    else if (open && ['Enter', ' '].includes(event.key)) choose(active)
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && event.key !== ' ') {
      const now = Date.now()
      search.current = {
        text:
          (now - search.current.at < 650 ? search.current.text : '') +
          event.key.toLocaleLowerCase('vi'),
        at: now
      }
      const found = options.findIndex(
        (option) =>
          !option.disabled && option.text.toLocaleLowerCase('vi').startsWith(search.current.text)
      )
      if (found >= 0) {
        setActive(found)
        setOpen(true)
      }
    }
  }
  useEffect(() => {
    if (!open) return
    const menu = list.current,
      button = trigger.current
    if (!menu || !button) return
    const place = () => {
      const bounds = button.getBoundingClientRect(),
        below = window.innerHeight - bounds.bottom - 16,
        above = bounds.top - 16
      const upward = below < 180 && above > below,
        height = Math.min(300, upward ? above : below)
      /* A narrow trigger (pill filters) must not squeeze the listbox to
         trigger width — options would wrap word by word. Widen to the
         longest option (measured on canvas), capped to the viewport. */
      const context = measureCanvas.current ??= document.createElement('canvas').getContext('2d')
      let widest = bounds.width
      if (context) {
        // Measure with an option's font, not the trigger's (pill triggers
        // are often smaller than the options they open).
        const sample = menu.querySelector('.select-option')
        context.font = window.getComputedStyle(sample ?? button).font
        // Menu padding + option padding + gap + check icon.
        for (const option of options) widest = Math.max(widest, context.measureText(option.text).width + 72)
      }
      const width = Math.min(window.innerWidth - 16, Math.max(bounds.width, Math.min(320, widest)))
      menu.style.width = width + 'px'
      menu.style.left = Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8)) + 'px'
      menu.style.maxHeight = Math.max(100, height) + 'px'
      menu.style.top = upward ? 'auto' : bounds.bottom + 8 + 'px'
      menu.style.bottom = upward ? window.innerHeight - bounds.top + 8 + 'px' : 'auto'
    }
    place()
    if (typeof menu.showPopover === 'function' && !menu.matches(':popover-open')) menu.showPopover()
    const outside = (event: PointerEvent) => {
      if (!menu.contains(event.target as Node) && !button.contains(event.target as Node))
        setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      if (typeof menu.hidePopover === 'function' && menu.matches(':popover-open'))
        menu.hidePopover()
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])
  useEffect(() => {
    if (open)
      list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open])
  return (
    <div className={`select-control ${className ?? ''}`}>
      <select
        {...props}
        ref={native}
        value={selected}
        disabled={disabled}
        aria-hidden="true"
        tabIndex={-1}
        className="select-native"
        onChange={(event) => {
          setInternal(event.target.value)
          onChange?.(event)
        }}
      >
        {children}
      </select>
      <button
        ref={trigger}
        id={id}
        type="button"
        className="select-trigger"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        aria-activedescendant={open && active >= 0 ? listId + '-' + active : undefined}
        disabled={disabled}
        onKeyDown={keydown}
        onClick={() => {
          setActive(options.findIndex((option) => option.value === selected))
          setOpen(!open)
        }}
      >
        <span>{chosen?.label ?? 'Chọn một mục'}</span>
        <ChevronDown size={17} />
      </button>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-labelledby={id}
        popover="manual"
        className={`select-options ${open ? 'is-open' : ''}`}
      >
        {options.map((option, index) => (
          <div
            key={option.value}
            id={listId + '-' + index}
            role="option"
            aria-selected={option.value === selected}
            aria-disabled={option.disabled || undefined}
            data-active={index === active}
            className="select-option"
            onPointerMove={() => {
              if (!option.disabled) setActive(index)
            }}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
          >
            <span>{option.label}</span>
            {option.value === selected && <Check size={16} />}
          </div>
        ))}
      </div>
    </div>
  )
}
export function Field({
  label,
  id,
  error,
  hint,
  children
}: PropsWithChildren<{ label: string; id: string; error?: string; hint?: string }>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <small className="field-error" role="alert">
          {error}
        </small>
      ) : hint ? (
        <small className="hint">{hint}</small>
      ) : null}
    </div>
  )
}
