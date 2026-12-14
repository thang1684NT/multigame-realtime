import type { Account, Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'
import { serialTransaction } from '../../shared/database/transaction.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'
import {
  XU_DAILY_GRANT, XU_DEFAULT_STAKE, XU_MAX_STAKE, XU_MIN_STAKE, XU_NEWBIE_GRANT,
  XU_PER_VANG, XU_RAKE_BPS, XU_STAKE_PRESETS
} from './xu.constants.js'

export type XuConfig = {
  xuPerVang: number
  rakeBps: number
  minStake: number
  maxStake: number
  presets: number[]
  newbieGrant: number
  dailyGrant: number
  exchangeEnabled: boolean
  dailyEnabled: boolean
}

export const XU_CONFIG_DEFAULTS: XuConfig = {
  xuPerVang: XU_PER_VANG,
  rakeBps: XU_RAKE_BPS,
  minStake: XU_MIN_STAKE,
  maxStake: XU_MAX_STAKE,
  presets: [...XU_STAKE_PRESETS],
  newbieGrant: XU_NEWBIE_GRANT,
  dailyGrant: XU_DAILY_GRANT,
  exchangeEnabled: true,
  dailyEnabled: true
}

const CONFIG_KEY = 'xu.config'

const xuConfigInput = z.strictObject({
  xuPerVang: z.number().int().min(1).max(100000).optional(),
  rakeBps: z.number().int().min(0).max(2000).optional(),
  minStake: z.number().int().min(1).max(1000000).optional(),
  maxStake: z.number().int().min(1).max(10000000).optional(),
  presets: z.array(z.number().int().min(1).max(10000000)).min(1).max(12).optional(),
  newbieGrant: z.number().int().min(0).max(10000000).optional(),
  dailyGrant: z.number().int().min(0).max(10000000).optional(),
  exchangeEnabled: z.boolean().optional(),
  dailyEnabled: z.boolean().optional()
})

export function normalizeConfig(raw: unknown): XuConfig {
  const merged = { ...XU_CONFIG_DEFAULTS, ...(raw && typeof raw === 'object' ? raw as Partial<XuConfig> : {}) }
  merged.presets = [...new Set(merged.presets.filter(value => Number.isInteger(value) && value >= merged.minStake && value <= merged.maxStake))].sort((a, b) => a - b)
  if (!merged.presets.length) merged.presets = [XU_DEFAULT_STAKE]
  return merged
}

export async function getXuConfig(db: Pick<PrismaClient, 'platformConfig'>): Promise<XuConfig> {
  const row = await db.platformConfig.findUnique({ where: { key: CONFIG_KEY } })
  return normalizeConfig(row?.value)
}

export async function updateXuConfig(db: PrismaClient, actor: Account, body: unknown): Promise<XuConfig> {
  requireAdmin(actor)
  const patch = xuConfigInput.parse(body)
  return serialTransaction(db, async tx => {
    const before = normalizeConfig((await tx.platformConfig.findUnique({ where: { key: CONFIG_KEY } }))?.value)
    const after = normalizeConfig({ ...before, ...patch })
    if (after.minStake > after.maxStake)
      throw new PublicError(400, 'INVALID_XU_CONFIG', 'Mức cược tối thiểu không được lớn hơn tối đa.')
    await tx.platformConfig.upsert({
      where: { key: CONFIG_KEY },
      create: { key: CONFIG_KEY, value: after as unknown as Prisma.InputJsonValue },
      update: { value: after as unknown as Prisma.InputJsonValue }
    })
    await tx.auditLog.create({
      data: { actorId: actor.id, action: 'XU_CONFIG_UPDATE', targetId: CONFIG_KEY, details: { before, after } }
    })
    return after
  })
}
