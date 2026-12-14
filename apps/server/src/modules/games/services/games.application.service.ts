import { Game } from '@prisma/client'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import type { GamesHttpRepository } from '../repositories/games.http.repository.js'
import { wordPackCatalog } from '../repositories/word.repository.js'
export function createGamesService(context: ApplicationContext, repository: GamesHttpRepository) {
  return {
    getCatalog: (async () => ({
      games:
        (await repository.platformConfig_findUnique({ where: { key: 'enabledGames' } }))?.value ??
        Object.values(Game),
      wordSets: wordPackCatalog()
    })) satisfies ServiceOperation
  }
}
