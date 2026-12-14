import { randomInt } from 'node:crypto'
import { z } from 'zod'
import type { VirtualAdaptiveTier, VirtualConfig, VirtualGame, VirtualGameConfig, VirtualRoomRow } from '@multigame/contracts/admin'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'
import { PublicError } from '../../../shared/errors/public.error.js'
import { DEFAULT_AVATARS } from '../../media/default-avatars.js'
import { normalizeConfig } from '../../xu/xu-config.service.js'
import { BOT_FINANCE_LIMITS_KEY, botFinanceLimitsFromRows } from '../../xu/bot-finance.service.js'
import { XU_MIN_STAKE, XU_MAX_STAKE } from '../../xu/xu.constants.js'
import type { ActiveRoom } from './room.service.js'

export const CONFIG_KEY = 'virtual.rooms'
export const virtualConfigKeys = [CONFIG_KEY, 'enabledGames', 'xu.config', BOT_FINANCE_LIMITS_KEY]
export const VIRTUAL_GAMES = ['CHESS', 'XIANGQI'] as const
export const BOT_ELOS = [1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750]
const game = z.enum(VIRTUAL_GAMES)
const weight = z.number().int().min(0).max(100)
const minutes = z.number().int().min(5).max(240)
const elo = z.number().int().refine(value => BOT_ELOS.includes(value), 'Elo phải từ 1000 đến 2750, cách nhau 250.')
const profileId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const positive = (values: Record<string, number>) => Object.values(values).some(value => value > 0)
const invalidWeights = 'Cần ít nhất một lựa chọn có trọng số lớn hơn 0.'
const defaultAdaptiveTiers = (): VirtualAdaptiveTier[] => [
  { maxOnline: 5, waitingPercent: 100, exhibitionPercent: 100 },
  { maxOnline: 15, waitingPercent: 80, exhibitionPercent: 80 },
  { maxOnline: 30, waitingPercent: 60, exhibitionPercent: 60 },
  { maxOnline: 50, waitingPercent: 40, exhibitionPercent: 40 },
  { maxOnline: 100, waitingPercent: 20, exhibitionPercent: 0 }
]
const adaptiveTiers = z.array(z.strictObject({
  maxOnline: z.number().int().min(0).max(1_000_000), waitingPercent: weight, exhibitionPercent: weight
})).min(1).max(10).refine(tiers => tiers.every((tier, index) => index === 0 || tier.maxOnline > tiers[index - 1].maxOnline),
  'Các ngưỡng trực tuyến phải tăng dần và không được trùng nhau.')

const gameConfig = z.strictObject({
  waiting: z.number().int().min(0).max(50), exhibition: z.number().int().min(0).max(20),
  limit: z.number().int().min(0).max(80), adaptive: z.boolean(), minMinutes: minutes, maxMinutes: minutes,
  adaptiveTiers: adaptiveTiers.default(defaultAdaptiveTiers), openPercent: weight, allowSpectators: z.boolean(),
  clocks: z.strictObject({ BULLET: weight, BLITZ: weight, RAPID: weight, STANDARD: weight }).refine(positive, invalidWeights),
  elos: z.record(z.string().refine(key => BOT_ELOS.map(String).includes(key)), weight).refine(positive, invalidWeights),
  stakes: z.record(z.string().regex(/^(0|[1-9]\d{0,7})$/), weight).refine(positive, invalidWeights)
}).refine(value => value.minMinutes <= value.maxMinutes, 'Thời gian tối đa phải lớn hơn hoặc bằng thời gian tối thiểu.')
  .refine(value => value.waiting + value.exhibition <= value.limit, 'Tổng số phòng tự động vượt giới hạn của trò chơi.')
export const configSchema = z.strictObject({
  revision: z.number().int().nonnegative(), games: z.strictObject({ CHESS: gameConfig, XIANGQI: gameConfig }),
  profiles: z.array(z.strictObject({ id: profileId, game, name: z.string().trim().min(2).max(24), elo,
    enabled: z.boolean(), avatar: z.number().int().min(1).max(DEFAULT_AVATARS.length).optional() })).max(100)
}).refine(c => new Set(c.profiles.map(p => p.id)).size === c.profiles.length, 'Mã hồ sơ đã tồn tại.')
export const roomSchema = z.strictObject({
  name: z.string().trim().min(2).max(50).optional(), game, botVsBot: z.boolean().optional(),
  clock: z.enum(['BULLET','BLITZ','RAPID','STANDARD']).optional(), variant: z.enum(['OPEN','HIDDEN']).optional(),
  xuStake: z.number().int().min(0).max(XU_MAX_STAKE).optional(), elo: elo.optional(), profileId: profileId.optional(),
  minutes: minutes.optional(), allowSpectators: z.boolean().optional()
})
export const roomRef = z.strictObject({ code: z.string().regex(/^[A-Z0-9]{6}$/), id: z.uuid() })
export type ConfigRow = { key: string; value: unknown }
export function availableStakes(rows: ConfigRow[], financeCap = botFinanceLimitsFromRows(rows).maxStake) {
  const xu = normalizeConfig(rows.find(row => row.key === 'xu.config')?.value)
  return xu.presets.filter(value => value >= Math.max(xu.minStake, XU_MIN_STAKE) &&
    value <= Math.min(xu.maxStake, XU_MAX_STAKE, financeCap || Infinity))
}

export function defaults(waiting: number, exhibition: number, presets: number[]): VirtualConfig {
  const settings = (): VirtualGameConfig => ({
    waiting, exhibition, limit: Math.max(30, waiting + exhibition), adaptive: false, adaptiveTiers: defaultAdaptiveTiers(),
    minMinutes: 60, maxMinutes: 120, allowSpectators: true, openPercent: 50,
    clocks: { BULLET: 20, BLITZ: 30, RAPID: 35, STANDARD: 15 },
    elos: Object.fromEntries(BOT_ELOS.map(value => [value, 1])),
    stakes: Object.fromEntries([0, ...presets].map(value => [value, value || !presets.length ? 1 : 0]))
  })
  return { revision: 0, games: { CHESS: settings(), XIANGQI: settings() }, profiles: [] }
}

// Newly added payment presets must not silently increase the cost of existing settings.
export function effectiveConfig(raw: VirtualConfig, presets: number[]): VirtualConfig {
  const config = structuredClone(raw)
  for (const settings of Object.values(config.games)) {
    settings.stakes = Object.fromEntries([0, ...presets].map(value => [value, settings.stakes[value] ?? 0]))
    if (!positive(settings.stakes)) settings.stakes[0] = 1
  }
  return config
}

export function validateStakes(config: VirtualConfig, presets: number[]) {
  for (const settings of Object.values(config.games)) {
    if (Object.entries(settings.stakes).some(([key, value]) => value && key !== '0' && !presets.includes(Number(key))))
      throw new PublicError(400, 'INVALID_STAKE', 'Mức Xu không còn hợp lệ. Hãy tải lại cấu hình.')
  }
}

export function weighted<T extends string>(weights: Record<T, number>): T {
  const keys = Object.keys(weights) as T[]
  let draw = randomInt(keys.reduce((sum, key) => sum + weights[key], 0))
  for (const key of keys) {
    draw -= weights[key]
    if (draw < 0) return key
  }
  throw new Error('Invalid distribution')
}

export function roomTargets(settings: VirtualGameConfig, online: number, enabled: boolean) {
  if (!enabled) return { waiting: 0, exhibition: 0 }
  if (!settings.adaptive) return { waiting: settings.waiting, exhibition: settings.exhibition }
  const tier = (settings.adaptiveTiers ?? defaultAdaptiveTiers()).find(entry => online <= entry.maxOnline)
  if (!tier) return { waiting: 0, exhibition: 0 }
  return {
    waiting: Math.round(settings.waiting * tier.waitingPercent / 100),
    exhibition: Math.round(settings.exhibition * tier.exhibitionPercent / 100)
  }
}

export function editable(room: ActiveRoom) {
  return Boolean(room.virtualRoom && !room.virtualRetiring && room.status === 'WAITING' && !room.matchId &&
    !room.xuStakeId && !room.xuLocked && room.players.every(player => player.isBot) && !room.spectators?.length)
}

export function virtualRow(room: ActiveRoom): VirtualRoomRow {
  const bot = room.players.find(player => player.isBot)
  const humans = room.players.filter(player => !player.isBot)
  const clock = (Object.keys(CASUAL_CLOCKS) as VirtualRoomRow['clock'][]).find(key => CASUAL_CLOCKS[key].seconds === room.settings?.timeSeconds)
  return {
    code: room.code, id: room.id!, game: room.game as VirtualGame, name: room.name,
    status: room.chessState?.winner || room.xiangqiState?.winner ? 'FINISHED' : room.status,
    nickname: bot?.nickname ?? '', elo: bot?.botElo ?? 0, botVsBot: Boolean(room.virtualBotVsBot),
    profileId: room.virtualProfileId ?? null, manual: Boolean(room.virtualManual), retiring: Boolean(room.virtualRetiring),
    expiresAt: room.virtualExpiresAt ?? null, players: room.players.length, bots: room.players.length - humans.length,
    humans: humans.length, connected: humans.filter(player => player.connected !== false).length,
    spectators: room.spectators?.length ?? 0, editable: editable(room), clock: clock ?? 'RAPID',
    variant: room.settings?.xiangqiVariant ?? null, xuStake: room.virtualBotVsBot ? 0 : room.settings?.xuStake ?? 0,
    allowSpectators: Boolean(room.settings?.allowSpectators)
  }
}
