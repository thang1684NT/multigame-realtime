import { useState, type KeyboardEvent } from 'react'

/** Display indices keep arrow navigation consistent when the board is flipped. */
export function useBoardNavigation(size: number, occupied?: (index: number) => boolean) {
  const [focus, setFocus] = useState(0)
  const length = size * size
  let active = focus
  if (occupied) {
    for (let i = 0; i < length && occupied(active); i++) active = (active + 1) % length
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -size, ArrowDown: size }[event.key]
    if (!offset || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button')
    const start = Array.prototype.indexOf.call(buttons, event.target)
    if (start < 0) return
    for (let next = start + offset; next >= 0 && next < length; next += offset) {
      if (Math.abs(offset) === 1 && Math.floor(next / size) !== Math.floor(start / size)) break
      if (!buttons[next].disabled) {
        buttons[next].focus()
        break
      }
    }
  }
  return { onKeyDown, cellProps: (index: number) => ({ tabIndex: active === index ? 0 : -1, onFocus: () => setFocus(index) }) }
}
