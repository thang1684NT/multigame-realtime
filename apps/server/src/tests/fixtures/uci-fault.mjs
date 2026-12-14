import { createInterface } from 'node:readline'
const mode = process.argv[2]
createInterface({ input: process.stdin }).on('line', command => {
  if (command === 'uci') process.stdout.write('option name Threads type spin default 1 min 1 max 1\nuciok\n')
  else if (command === 'isready') process.stdout.write('readyok\n')
  else if (command.startsWith('go') && mode === 'exit') process.exit(3)
  else if (command.startsWith('go') && mode === 'legal') process.stdout.write('bestmove e2e4\n')
  else if (command === 'quit') process.exit(0)
})
