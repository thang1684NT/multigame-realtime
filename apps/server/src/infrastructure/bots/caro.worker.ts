import { parentPort } from 'node:worker_threads'
import { caroBot } from '../../game-engines/shared/bot.providers.js'
import type { CaroGameState } from '../../game-engines/caro/caro.engine.js'

if (!parentPort) throw new Error('Caro worker requires parentPort')
parentPort.on('message', (input: { state: CaroGameState; difficulty: string }) => {
  try { parentPort!.postMessage({ result: caroBot(input.state, input.difficulty) }) }
  catch { parentPort!.postMessage({ error: 'Caro search failed' }) }
})
