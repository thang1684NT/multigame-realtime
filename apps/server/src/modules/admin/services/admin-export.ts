import type { Account } from '@prisma/client'
import type { Response } from 'express'
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import { AdminManagementService } from './admin-management.service.js'
import { AdminWalletService } from './admin-wallet.service.js'

export const exportKind = z.enum(['users', 'audit', 'wallet'])
export type ExportKind = z.infer<typeof exportKind>
export const EXPORT_MAX_ROWS = 10_000
const PAGE = 100
const text = z.string().max(100)
/** Filters each export accepts: the same ones its list page sends. Unknown keys are rejected (400). */
const exportFilters = {
  users: z
    .strictObject({ q: text, role: text, kind: text, status: text, sort: text, direction: text, createdFrom: text, createdTo: text })
    .partial(),
  audit: z.strictObject({ q: text, action: text, targetId: text, actorId: text, from: text, to: text }).partial(),
  wallet: z.strictObject({ accountId: text, kind: text, q: text }).partial()
}

/**
 * One CSV cell. Values that a spreadsheet would evaluate as a formula (= + - @, tab, CR) are prefixed
 * with an apostrophe (CSV/formula injection), then the cell is always quoted with quotes doubled.
 */
export function csvCell(value: unknown): string {
  // Real numbers (e.g. a negative wallet amount) stay numeric so spreadsheet sums keep working.
  if (typeof value === 'number' && Number.isFinite(value)) return '"' + String(value) + '"'
  let text =
    value == null ? '' : value instanceof Date ? value.toISOString() : typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}
export const csvLine = (cells: unknown[]) => cells.map(csvCell).join(',') + '\r\n'

type Row = Record<string, unknown>
const columns: Record<ExportKind, Array<[string, (r: Row) => unknown]>> = {
  users: [
    ['id', (r) => r.id],
    ['username', (r) => r.username],
    ['displayName', (r) => r.displayName],
    ['email', (r) => r.email],
    ['role', (r) => r.role],
    ['isGuest', (r) => r.isGuest],
    ['bannedUntil', (r) => r.bannedUntil],
    ['balance', (r) => r.balance],
    ['ownedSkins', (r) => r.ownedSkins],
    ['createdAt', (r) => r.createdAt]
  ],
  audit: [
    ['id', (r) => r.id],
    ['createdAt', (r) => r.createdAt],
    ['action', (r) => r.action],
    ['actorId', (r) => r.actorId],
    ['actorName', (r) => r.actorName],
    ['targetId', (r) => r.targetId],
    ['targetName', (r) => r.targetName],
    ['details', (r) => r.details]
  ],
  wallet: [
    ['id', (r) => r.id],
    ['createdAt', (r) => r.createdAt],
    ['accountId', (r) => r.accountId],
    ['username', (r) => (r.account as { username?: string } | null)?.username],
    ['kind', (r) => r.kind],
    ['amount', (r) => r.amount],
    ['balanceAfter', (r) => r.balanceAfter],
    ['reason', (r) => r.reason]
  ]
}

/**
 * Streams a CSV of the same filtered list the admin page shows (ADMIN only; caller checks the role),
 * page by page so memory stays flat, capped at EXPORT_MAX_ROWS. Writes an EXPORT audit entry at the end.
 */
export async function streamExport(
  db: PrismaClient,
  actor: Account,
  kind: ExportKind,
  query: Record<string, unknown>,
  res: Response
) {
  const users = new AdminManagementService(db),
    wallet = new AdminWalletService(db)
  const filters: Record<string, string | undefined> = exportFilters[kind].parse(
    Object.fromEntries(Object.entries(query).filter(([key]) => key !== 'page' && key !== 'pageSize'))
  )
  const load = (page: number): Promise<{ items: Row[]; pageCount: number }> => {
    const q = { ...filters, page, pageSize: PAGE }
    if (kind === 'users') return users.users(actor, q) as Promise<{ items: Row[]; pageCount: number }>
    if (kind === 'audit') return users.audit(q, actor) as Promise<{ items: Row[]; pageCount: number }>
    return wallet.ledger(q) as Promise<{ items: Row[]; pageCount: number }>
  }
  // Validate filters before any byte is sent so a bad query still gets a JSON 400.
  const first = await load(1)
  const date = new Date().toISOString().slice(0, 10)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="multigame-${kind}-${date}.csv"`)
  res.setHeader('Cache-Control', 'no-store')
  res.write('\uFEFF' + csvLine(columns[kind].map(([name]) => name)))
  let rows = 0
  let batch = first
  for (let page = 1; ; ) {
    for (const item of batch.items) {
      if (rows >= EXPORT_MAX_ROWS) break
      res.write(csvLine(columns[kind].map(([, pick]) => pick(item))))
      rows++
    }
    page++
    if (rows >= EXPORT_MAX_ROWS || page > batch.pageCount) break
    batch = await load(page)
  }
  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'EXPORT',
      details: { kind, rows, truncated: rows >= EXPORT_MAX_ROWS, filters: JSON.parse(JSON.stringify(filters)) }
    }
  })
  res.end()
}
