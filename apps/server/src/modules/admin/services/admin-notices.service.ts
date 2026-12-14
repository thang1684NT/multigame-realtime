import type { Account, Prisma, PrismaClient } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { adminBus } from '../../../infrastructure/messaging/admin.bus.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { requireAdmin } from '../../cosmetics/cosmetics.service.js'
import {
  applyNoticeConfig,
  isActive,
  noticesLoaded,
  MAX_STORED_ANNOUNCEMENTS,
  parseAnnouncements,
  parseMaintenance,
  publicNotices
} from './platform-notices.js'

const MAX_DURATION_MS = 30 * 86400000
const text = z.string().trim().min(3).max(300)

/** ADMIN-managed announcements and maintenance mode, stored in PlatformConfig and audited. */
export class AdminNoticesService {
  constructor(private readonly db: PrismaClient) {}

  async list(actor: Account) {
    requireAdmin(actor)
    const rows = await this.db.platformConfig.findMany({ where: { key: { in: ['announcements', 'maintenance'] } } })
    const now = Date.now()
    return {
      announcements: parseAnnouncements(rows.find((r) => r.key === 'announcements')?.value).map((a) => ({
        ...a,
        active: isActive(a, now)
      })),
      maintenance: parseMaintenance(rows.find((r) => r.key === 'maintenance')?.value)
    }
  }

  async create(actor: Account, body: unknown) {
    requireAdmin(actor)
    const i = z
      .strictObject({
        text,
        level: z.enum(['INFO', 'WARNING']).default('INFO'),
        endsAt: z.string().datetime({ offset: true }).nullish()
      })
      .parse(body)
    const now = Date.now()
    if (i.endsAt && (Date.parse(i.endsAt) <= now || Date.parse(i.endsAt) > now + MAX_DURATION_MS))
      throw new PublicError(400, 'INVALID_END', 'Thời điểm kết thúc phải trong tương lai và không quá 30 ngày.')
    const announcement = {
      id: randomUUID(),
      text: i.text,
      level: i.level,
      createdAt: new Date(now).toISOString(),
      createdBy: actor.id,
      endsAt: i.endsAt ? new Date(i.endsAt).toISOString() : null,
      endedAt: null
    }
    await serialTransaction(this.db, async (tx) => {
      const current = parseAnnouncements((await tx.platformConfig.findUnique({ where: { key: 'announcements' } }))?.value)
      const next = [announcement, ...current].slice(0, MAX_STORED_ANNOUNCEMENTS)
      await this.save(tx, 'announcements', next)
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'ANNOUNCEMENT_CREATE',
          targetId: announcement.id,
          details: { text: i.text, level: i.level, endsAt: announcement.endsAt }
        }
      })
    })
    await this.broadcast()
    return announcement
  }

  async end(actor: Account, id: string) {
    requireAdmin(actor)
    const ended = await serialTransaction(this.db, async (tx) => {
      const current = parseAnnouncements((await tx.platformConfig.findUnique({ where: { key: 'announcements' } }))?.value)
      const target = current.find((a) => a.id === id)
      if (!target) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy thông báo.')
      if (target.endedAt) return false
      await this.save(
        tx,
        'announcements',
        current.map((a) => (a.id === id ? { ...a, endedAt: new Date().toISOString() } : a))
      )
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'ANNOUNCEMENT_END', targetId: id, details: { text: target.text } } })
      return true
    })
    if (ended) await this.broadcast()
    return { ok: true, alreadyEnded: !ended }
  }

  async setMaintenance(actor: Account, body: unknown) {
    requireAdmin(actor)
    const i = z
      .strictObject({ enabled: z.boolean(), message: z.string().trim().max(300).default(''), reason: text })
      .parse(body)
    await serialTransaction(this.db, async (tx) => {
      await this.save(tx, 'maintenance', { enabled: i.enabled, message: i.message })
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: i.enabled ? 'MAINTENANCE_ON' : 'MAINTENANCE_OFF',
          details: { message: i.message, reason: i.reason }
        }
      })
    })
    await this.broadcast()
    return { enabled: i.enabled, message: i.message }
  }

  /** Public: what every player sees (active announcements, maintenance flag). */
  async current() {
    // The platform tick refreshes this copy every few seconds; read the database only before the first load.
    if (!noticesLoaded())
      applyNoticeConfig(await this.db.platformConfig.findMany({ where: { key: { in: ['announcements', 'maintenance'] } } }))
    return publicNotices()
  }

  private save(tx: Prisma.TransactionClient, key: string, value: unknown) {
    const json = value as Prisma.InputJsonValue
    return tx.platformConfig.upsert({ where: { key }, create: { key, value: json }, update: { value: json } })
  }

  /** Every API process reloads and pushes the new notices to its sockets right away. */
  private broadcast() {
    return adminBus.publish({ type: 'notices:refresh' })
  }
}
