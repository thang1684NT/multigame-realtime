import { readFileSync } from 'node:fs'
const builtin = JSON.parse(
  readFileSync(
    new URL('../../../game-engines/pictionary/data/words.vi.json', import.meta.url),
    'utf8'
  )
) as Record<string, string[]>
let custom: Record<string, string[]> = {}
export function setCustomWordPacks(packs: Record<string, string[]>) {
  custom = packs
}
export function getWordPack(key?: string) {
  return key ? { ...builtin, ...custom }[key] : undefined
}
export function wordPackCatalog() {
  return Object.entries({ ...builtin, ...custom }).map(([key, words]) => ({
    key,
    count: words.length
  }))
}
