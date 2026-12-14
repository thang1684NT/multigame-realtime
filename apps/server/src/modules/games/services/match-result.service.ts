import { Prisma, type PrismaClient } from '@prisma/client'
import { UNO_RANKED_PLAYERS, UNO_START_RATING } from '@multigame/contracts/uno'
import { unoGetResult } from '../../../game-engines/uno/uno.engine.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { unoMatchPlayers, type ActiveRoom } from '../../rooms/services/room.service.js'
import { recordVirtualProfileResult } from '../../rooms/services/virtual-profile-stats.service.js'
import { botKey, humanKey, recordChessRatings } from './chess-rating.service.js'
import { recordXiangqiRatings, restoreXiangqiRatings } from './xiangqi-rating.service.js'
import { settleStakeTx, SYSTEM_BOT_WINNER } from '../../xu/xu.service.js'

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
export function outcome(room: ActiveRoom) {
  const meo = room.meoState
  if (meo?.core.phase.t === 'over') return { winners: [meo.seats[meo.core.phase.winner].socketId], draw: false, reason: room.finishReason ?? 'LAST_SURVIVOR' }
  const state = room.caroState ?? room.chessState ?? room.xiangqiState
  if (state?.winner) {
    const winner =
      state.winner === 'DRAW'
        ? null
        : (state.players as Record<string, { socketId: string; nickname: string }>)[state.winner]
    return {
      winners: winner ? [winner.socketId] : [],
      draw: !winner,
      reason:
        room.finishReason ?? room.chessState?.reason ?? room.xiangqiState?.reason ?? (winner ? 'FIVE_IN_ROW' : 'BOARD_FULL')
    }
  }
  if (room.unoState?.status === 'FINISHED' && room.unoState.winnerSocketId) {
    return { winners: [room.unoState.winnerSocketId], draw: false, reason: room.finishReason ?? 'HAND_EMPTY' }
  }
  if (room.pictionaryState?.status === 'FINISHED') {
    const entries = Object.entries(room.pictionaryState.scores),
      top = Math.max(...entries.map(([, score]) => score.score))
    const winners = entries.filter(([, score]) => score.score === top).map(([id]) => id)
    return { winners, draw: winners.length === entries.length, reason: 'ROUNDS_COMPLETE' }
  }
  return null
}

function validUnoStandings(room: ActiveRoom) {
  const state = room.unoState
  const placements = state?.placements
  if (!state || !placements || placements.length !== UNO_RANKED_PLAYERS ||
      state.order.length !== UNO_RANKED_PLAYERS || room.players.length !== UNO_RANKED_PLAYERS) return false
  const seats = new Set(state.order)
  return seats.size === UNO_RANKED_PLAYERS &&
    room.players.every(player => player.accountId && seats.has(player.socketId)) &&
    new Set(room.players.map(player => player.socketId)).size === seats.size &&
    new Set(placements.map(entry => entry.socketId)).size === seats.size &&
    new Set(placements.map(entry => entry.place)).size === seats.size &&
    placements.every(entry => seats.has(entry.socketId) && Number.isInteger(entry.place) &&
      entry.place >= 1 && entry.place <= seats.size && (entry.place === 1) === (entry.socketId === state.winnerSocketId))
}

export async function persistMatch(prisma: PrismaClient, liveRoom: ActiveRoom) {
  if (!liveRoom.matchId) return
  const matchId = liveRoom.matchId
  const room = structuredClone(liveRoom)
  if (room.meoState) room.players = room.meoState.seats
  if (room.game === 'UNO') {
    room.players = unoMatchPlayers(room)
    if (room.players.length > 2) {
      delete room.settings?.xuStake
      delete room.settings?.xuAcceptedBy
    }
  }
  // People watching a Pictionary game (they sat out a rematch) are not participants.
  if (room.pictionaryState) room.players = room.players.filter((player) => room.pictionaryState!.scores[player.socketId])
  const participants = room.players.map((player) => ({
    socketId: player.socketId,
    accountId: player.accountId,
    nickname: player.nickname,
    isBot: player.isBot,
    botProfileId: player.botProfileId,
    botElo: player.botElo,
    rating: player.rating,
    registered: player.registered
  }))
  const recordParticipants = async (db: Prisma.TransactionClient) => {
    await db.matchRecord.upsert({
      where: { id: matchId },
      update: {},
      create: {
        id: matchId,
        roomCode: room.code,
        game: room.game,
        mode: room.settings?.mode ?? 'CASUAL',
        chessPool: room.settings?.chessPool,
        xiangqiVariant: room.game === 'XIANGQI' ? room.settings?.xiangqiVariant ?? 'OPEN' : undefined,
        participants: json(participants),
        config: json({ ...room.settings, visibility: room.visibility })
      }
    })
    for (const accountId of new Set(
      participants.map((player) => player.accountId).filter((id): id is string => Boolean(id))
    )) {
      await db.matchParticipant.upsert({
        where: { matchId_accountId: { matchId, accountId } },
        create: { matchId, accountId },
        update: {}
      })
    }
  }
  // Note: the stake's matchId is attached inside settleStakeTx (only on the
  // IN_GAME -> FINISHED transition). Attaching here would wrongly link a
  // freshly escrowed rematch stake to the just-finished match on re-persist.
  const result = outcome(room)
  const cardGame = room.game === 'UNO' || room.game === 'MEONO'
  if (!cardGame) await recordParticipants(prisma)
  if (!result) {
    if (cardGame) await serialTransaction(prisma, recordParticipants)
    return
  }
  const settle = async (tx: Prisma.TransactionClient) => {
    if (cardGame) await recordParticipants(tx)
    const endedAt = new Date()
    const changed = await tx.matchRecord.updateMany({
      where: { id: matchId, status: 'IN_GAME' },
      data: {
        status: 'FINISHED',
        endedAt,
        result: json(result),
        participants: json(participants),
        finalState: json(room.meoState ? { winnerSocketId: result.winners[0], status: 'FINISHED' } : room.game === 'UNO' && room.unoState
          ? { status: room.unoState.status, ...unoGetResult(room.unoState), departedSocketIds: room.unoState.departedSocketIds }
          : room.caroState ?? room.chessState ?? room.xiangqiState ?? room.pictionaryState),
        actions: json(room.meoState ? room.meoState.log.map(text => ({ type: 'meono:public', actor: 'table', payload: { text } })) : room.actions ?? [])
      }
    })
    if (room.game === 'MEONO') return []
    if (!changed.count) {
      if (room.game === 'XIANGQI') return restoreXiangqiRatings(tx, room)
      if (room.game !== 'CHESS' || !room.settings?.chessPool) {
        const changes = await tx.ratingChange.findMany({ where: { matchId } })
        const ratings = room.game === 'UNO' && changes.length ? await tx.rating.findMany({
          where: { game: 'UNO', accountId: { in: changes.map(change => change.accountId) } },
          select: { accountId: true, rankedPlayed: true }
        }) : []
        return room.players.flatMap(player => {
          const change = changes.find(change => change.accountId === player.accountId)
          const played = ratings.find(row => row.accountId === player.accountId)?.rankedPlayed ?? 10
          return change ? [{ socketId: player.socketId, before: change.before, after: change.after, placementPlayed: Math.min(10, played) }] : []
        })
      }
      // Snapshot persistence may have committed the result on a cloned room first.
      const changes = await tx.chessRatingChange.findMany({ where: { matchId } })
      const rows = await tx.chessRating.findMany({ where: {
        pool: room.settings.chessPool, ownerKey: { in: changes.map(change => change.ownerKey) }
      } })
      return room.players.flatMap(player => {
        const key = player.isBot && player.botProfileId ? botKey(player.botProfileId)
          : player.accountId ? humanKey(player.accountId) : undefined
        const change = changes.find(change => change.ownerKey === key)
        const row = rows.find(row => row.ownerKey === key)
        return change && row ? [{ socketId: player.socketId, before: change.before,
          after: change.after, placementPlayed: row.placementPlayed }] : []
      })
    }
    await recordVirtualProfileResult(tx, room, result, endedAt)
    if (room.xuStakeId) {
      const winnerPlayer = !result.draw && result.winners.length === 1
        ? room.players.find(player => player.socketId === result.winners[0])
        : undefined
      await settleStakeTx(tx, room.xuStakeId, result.draw ? null : winnerPlayer?.isBot ? SYSTEM_BOT_WINNER : winnerPlayer?.accountId ?? null, matchId)
    }
    const chessResults = room.game === 'XIANGQI' ? await recordXiangqiRatings(tx, room, result) : await recordChessRatings(tx, room, result)
    const humans = room.players.filter((player) => player.accountId && !player.isBot)
    const before = await Promise.all(
      humans.map((player) =>
        tx.rating.upsert({
          where: { accountId_game: { accountId: player.accountId!, game: room.game } },
          update: {},
          create: { accountId: player.accountId!, game: room.game, ...(room.game === 'UNO' ? { rating: UNO_START_RATING } : {}) }
        })
      )
    )
    const ranked =
      room.game !== 'XIANGQI' && !room.settings?.chessPool && room.settings?.mode === 'RANKED' &&
      (room.game !== 'UNO' || validUnoStandings(room)) &&
      room.players.every((player) => player.registered && !player.isBot) &&
      new Set(humans.map((player) => player.accountId)).size === humans.length
    const season = await tx.season.findFirst({
      where: { startsAt: { lte: new Date() }, endsAt: { gt: new Date() } }
    })
    const genericResults: Array<{ socketId: string; before: number; after: number; placementPlayed: number }> = []
    for (let i = 0; i < humans.length; i++) {
      const player = humans[i],
        old = before[i]
      const won = result.winners.includes(player.socketId)
      const unoPlacement = room.game === 'UNO' ? room.unoState?.placements?.find((entry) => entry.socketId === player.socketId) : undefined
      const score =
        unoPlacement && humans.length > 1
          ? (humans.length - unoPlacement.place) / (humans.length - 1)
          : room.pictionaryState && humans.length > 1
          ? humans
              .filter((other) => other.socketId !== player.socketId)
              .reduce((sum, other) => {
                const mine = room.pictionaryState!.scores[player.socketId]?.score ?? 0,
                  theirs = room.pictionaryState!.scores[other.socketId]?.score ?? 0
                return sum + (mine === theirs ? 0.5 : mine > theirs ? 1 : 0)
              }, 0) /
            (humans.length - 1)
          : result.draw
            ? 0.5
            : won
              ? 1
              : 0
      const expected =
        before.length > 1
          ? before
              .filter((_, index) => index !== i)
              .reduce(
                (sum, other) => sum + 1 / (1 + 10 ** ((other.rating - old.rating) / 400)),
                0
              ) /
            (before.length - 1)
          : score
      const kFactor = room.game === 'UNO' && old.rankedPlayed < 10 ? 64 : 32
      let delta = ranked ? Math.round(kFactor * (score - expected)) : 0
      if (ranked && room.game === 'UNO') delta = Math.max(-old.rating, delta)
      if (ranked) genericResults.push({ socketId: player.socketId, before: old.rating, after: old.rating + delta,
        placementPlayed: room.game === 'UNO' ? Math.min(10, old.rankedPlayed + 1) : 10 })
      await tx.rating.update({
        where: { id: old.id },
        data: {
          rating: { increment: delta },
          played: { increment: 1 },
          rankedPlayed: { increment: ranked ? 1 : 0 },
          wins: { increment: !result.draw && won ? 1 : 0 },
          losses: { increment: !result.draw && !won ? 1 : 0 },
          draws: { increment: result.draw ? 1 : 0 }
        }
      })
      if (ranked)
        await tx.ratingChange.create({
          data: {
            matchId: room.matchId!,
            accountId: player.accountId!,
            game: room.game,
            ...(room.game === 'UNO' ? { formula: `elo-v1-k${kFactor}` } : {}),
            before: old.rating,
            after: old.rating + delta
          }
        })
      if (ranked && season) {
        const seasonRow = await tx.seasonRating.upsert({
          where: {
            seasonId_accountId_game: {
              seasonId: season.id,
              accountId: player.accountId!,
              game: room.game
            }
          },
          update: {},
          create: {
            seasonId: season.id,
            accountId: player.accountId!,
            game: room.game,
            rating: room.game === 'UNO' ? old.rating : Math.round(1000 + (old.rating - 1000) / 2)
          }
        })
        await tx.seasonRating.update({
          where: { id: seasonRow.id },
          data: { rating: { increment: delta }, played: { increment: 1 } }
        })
      }
      const keys = [
        'FIRST_MATCH',
        ...(!result.draw && won ? ['FIRST_WIN', ...(old.wins + 1 >= 5 ? ['FIVE_WINS'] : [])] : []),
        ...(room.game === 'CHESS' && won && room.chessState?.reason === 'CHECKMATE'
          ? ['CHECKMATE']
          : []),
        ...(room.game === 'PICTIONARY' ? ['ARTIST'] : [])
      ]
      if (room.caroState?.winningLine && room.caroState.winningLine.length >= 5 && won && room.caroState.moveCount <= 9)
        keys.push('PERFECT_CARO')
      if (room.pictionaryState?.fastGuessedSocketIds?.includes(player.socketId))
        keys.push('FAST_GUESSER')
      if (
        (await tx.rating.count({ where: { accountId: player.accountId!, played: { gt: 0 } } })) >= 3
      )
        keys.push('THREE_GAMES')
      if (won && !result.draw) {
        const recent = await tx.matchRecord.findMany({
          where: { status: 'FINISHED', memberships: { some: { accountId: player.accountId! } } },
          orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
          select: { participants: true, result: true },
          take: 3
        })
        let streak = 0
        for (const match of recent) {
          const participants = match.participants as Array<{ accountId?: string; socketId: string }>
          const participant = participants.find((value) => value.accountId === player.accountId)
          if (!participant) continue
          const previous = match.result as { winners: string[]; draw: boolean }
          if (previous.draw || !previous.winners.includes(participant.socketId)) break
          if (++streak >= 3) {
            keys.push('WIN_STREAK')
            break
          }
        }
      }
      for (const key of keys) {
        const existing = await tx.achievement.findUnique({
          where: { accountId_key: { accountId: player.accountId!, key } }
        })
        if (!existing) {
          await tx.achievement.create({ data: { accountId: player.accountId!, key } })
          await tx.notification.create({
            data: { accountId: player.accountId!, text: 'Thành tích mới: ' + key }
          })
        }
      }
    }
    return chessResults?.length ? chessResults : genericResults
  }
  // A departed seat may finish another round before this one settles. Retry conflicting Elo updates.
  const ratingResults = cardGame ? await serialTransaction(prisma, settle) : await prisma.$transaction(settle)
  if (ratingResults?.length && liveRoom.matchId === matchId) {
    liveRoom.ratingResults = ratingResults.map(result => {
      const original = room.players.find(player => player.socketId === result.socketId)
      const current = liveRoom.players.find(player => original?.isBot
        ? player.botProfileId === original.botProfileId
        : player.accountId === original?.accountId)
      return { ...result, socketId: current?.socketId ?? result.socketId }
    })
    for (const result of liveRoom.ratingResults) {
      const player = liveRoom.players.find(player => player.socketId === result.socketId)
      if (player && (room.game === 'CHESS' || room.game === 'UNO')) { player.rating = result.after; player.placementPlayed = result.placementPlayed }
    }
  }
}
