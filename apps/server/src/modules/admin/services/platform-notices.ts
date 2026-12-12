import { z } from 'zod'

/**
 * System announcements and maintenance mode. Stored in PlatformConfig ('announcements', 'maintenance'), so every
 * API process picks them up from the platform tick; this module holds the process-local copy used by sockets.
 */
export const announcementSchema = z.object({
  id: z.string().uuid(),
  text: z.string().min(1).max(300),
  level: z.enum(['INFO', 'WARNING']),
  createdAt: z.string(),
  createdBy: z.string(),
  endsAt: z.string().nullable(),
  endedAt: z.string().nullable()
})
export type Announcement = z.infer<typeof announcementSchema>
export const maintenanceSchema = z.object({ enabled: z.boolean(), message: z.string().max(300) })
export type Maintenance = z.infer<typeof maintenanceSchema>

export const MAX_STORED_ANNOUNCEMENTS = 30
export const DEFAULT_MAINTENANCE_MESSAGE =
  'Hệ thống đang bảo trì: tạm ngưng tạo phòng và bắt đầu ván mới. Các ván đang chơi vẫn tiếp tục.'

let announcements: Announcement[] = []
let maintenance: Maintenance = { enabled: false, message: '' }
let lastSignature = ''
let loaded = false
export const noticesLoaded = () => loaded

export const parseAnnouncements = (value: unknown): Announcement[] =>
  Array.isArray(value) ? value.flatMap((a) => (announcementSchema.safeParse(a).success ? [a as Announcement] : [])) : []
export const parseMaintenance = (value: unknown): Maintenance =>
  maintenanceSchema.safeParse(value).success ? (value as Maintenance) : { enabled: false, message: '' }

export const isActive = (a: Announcement, now = Date.now()) =>
  !a.endedAt && (!a.endsAt || Date.parse(a.endsAt) > now)

/** What players receive: only active announcements, without the author's account id. */
export function publicNotices(now = Date.now()) {
  return {
    announcements: announcements
      .filter((a) => isActive(a, now))
      .map(({ id, text, level, createdAt, endsAt }) => ({ id, text, level, createdAt, endsAt })),
    maintenance: maintenance.enabled
      ? { enabled: true, message: maintenance.message || DEFAULT_MAINTENANCE_MESSAGE }
      : { enabled: false, message: '' }
  }
}

/** Applies config rows; returns true when what players see has changed (so the caller broadcasts it). */
export function applyNoticeConfig(rows: Array<{ key: string; value: unknown }>, now = Date.now()) {
  announcements = parseAnnouncements(rows.find((r) => r.key === 'announcements')?.value)
  maintenance = parseMaintenance(rows.find((r) => r.key === 'maintenance')?.value)
  loaded = true
  const signature = JSON.stringify(publicNotices(now))
  const changed = signature !== lastSignature
  lastSignature = signature
  return changed
}

export const maintenanceActive = () => maintenance.enabled
export const maintenanceMessage = () => maintenance.message || DEFAULT_MAINTENANCE_MESSAGE

/** Socket events that start a new room or match; blocked for non-admins during maintenance. */
export function blockedByMaintenance(event: string, payload: unknown, role: string | undefined) {
  if (!maintenance.enabled || role === 'ADMIN') return false
  if (['room:create', 'game:start', 'matchmaking:join'].includes(event)) return true
  return event === 'room:ready' && (payload as { ready?: unknown } | undefined)?.ready === true
}
