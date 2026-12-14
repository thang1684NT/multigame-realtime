/** Leading words that say only what kind of thing it is, so getting one right means little. */
const GENERIC_WORDS = new Set(['con', 'cai', 'qua', 'cay', 'banh', 'quyen', 'ngon', 'hon', 'xe', 'may', 'san', 'chiec', 'doi'])

function words(text: string) {
  return text.trim().toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/)
}

/** True when one insertion, deletion or substitution turns `a` into `b`. */
function oneEditApart(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  const skipA = a.length >= b.length ? 1 : 0
  const skipB = b.length >= a.length ? 1 : 0
  return a.slice(start + skipA) === b.slice(start + skipB)
}

/**
 * A wrong guess worth a "nearly there": a single typo in one longer word, or every word but one
 * including at least one that actually narrows the answer down.
 */
export function isCloseGuess(guess: string, secret: string) {
  const said = words(guess), answer = words(secret)
  if (said.length === answer.length) {
    const wrong = answer.map((word, index) => [said[index]!, word] as const).filter(([a, b]) => a !== b)
    return wrong.length === 1 && wrong[0]![1].length >= 4 && oneEditApart(wrong[0]![0], wrong[0]![1])
  }
  return (
    answer.length >= 2 &&
    said.length === answer.length - 1 &&
    said.every((word) => answer.includes(word)) &&
    said.some((word) => !GENERIC_WORDS.has(word))
  )
}
