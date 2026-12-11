import { cpSync, mkdirSync } from 'node:fs'
mkdirSync(new URL('../dist/game-engines/pictionary/data/', import.meta.url), { recursive: true })
cpSync(new URL('../src/game-engines/pictionary/data/', import.meta.url), new URL('../dist/game-engines/pictionary/data/', import.meta.url), { recursive: true })
