let words: string[] = []
export function setBlockedWords(value: string[]) {
  words = value
}
export function filterChatText(text: string) {
  for (const word of words)
    text = text.replace(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), '***')
  return text
}
