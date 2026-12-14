import { createHmac } from 'node:crypto'
import { PayOS } from '@payos/node'
import { PublicError } from '../../shared/errors/public.error.js'

export type CreatedPaymentLink = {
  paymentLinkId: string
  checkoutUrl: string
  qrCode: string
  expiredAt?: number
  status?: string
}
export type ProviderPaymentLink = {
  paymentLinkId?: string
  status: string
  amountPaid?: number
  transactions?: Array<{ reference?: string; amount?: number }>
}
export type VerifiedWebhook = {
  orderCode: number
  amount: number
  currency: string
  paymentLinkId: string
  reference?: string
  code: string
  desc?: string
}
export interface PayGateway {
  readonly mock: boolean
  create(input: { orderCode: number; amount: number; description: string; returnUrl: string; cancelUrl: string; expiredAt?: number }): Promise<CreatedPaymentLink>
  get(orderCode: number): Promise<ProviderPaymentLink>
  cancel(orderCode: number): Promise<void>
  verify(body: unknown): Promise<VerifiedWebhook>
}

export const MOCK_CHECKSUM_KEY = 'mock-payosc-checksum-key-for-local-tests'
export function mockChecksumKey(): string {
  return process.env.PAYOS_CHECKSUM_KEY || MOCK_CHECKSUM_KEY
}
export function mockAllowed(): boolean {
  if (process.env.NODE_ENV === 'production') return false
  return Boolean(process.env.VITEST || process.env.LOCAL_TEST_DATABASE || process.env.PAYOS_MOCK === '1' || process.env.NODE_ENV !== 'production')
}
export function payosConfigured(): boolean {
  return Boolean(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY)
}

/** PayOS signature: HMAC-SHA256 over sorted `key=value` pairs of data. Exported for tests/mock. */
export function signPayosData(data: Record<string, unknown>, checksumKey: string): string {
  const query = Object.keys(data).sort().filter(key => data[key] !== undefined && data[key] !== null && data[key] !== '').map(key => `${key}=${data[key]}`).join('&')
  return createHmac('sha256', checksumKey).update(query).digest('hex')
}
export function buildMockWebhook(data: VerifiedWebhook, checksumKey = mockChecksumKey()) {
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) as Record<string, unknown>
  return { code: '00', desc: 'success', success: true, data: clean, signature: signPayosData(clean, checksumKey) }
}

class MockGateway implements PayGateway {
  readonly mock = true
  // In-memory registry so reconcile (get) works within the same process during local dev/tests.
  private links = new Map<number, ProviderPaymentLink>()
  async create(input: { orderCode: number; returnUrl: string; expiredAt?: number }): Promise<CreatedPaymentLink> {
    const link: ProviderPaymentLink = { paymentLinkId: `mock-${input.orderCode}`, status: 'PENDING', amountPaid: 0 }
    this.links.set(input.orderCode, link)
    const separator = input.returnUrl.includes('?') ? '&' : '?'
    return {
      paymentLinkId: link.paymentLinkId!,
      checkoutUrl: `${input.returnUrl}${separator}mockPay=1&orderCode=${input.orderCode}`,
      qrCode: '',
      expiredAt: input.expiredAt,
      status: 'PENDING'
    }
  }
  async get(orderCode: number): Promise<ProviderPaymentLink> {
    return this.links.get(orderCode) ?? { status: 'PENDING', amountPaid: 0 }
  }
  async cancel(orderCode: number): Promise<void> {
    const link = this.links.get(orderCode)
    if (link) link.status = 'CANCELLED'
  }
  markPaid(orderCode: number, amount: number, reference = 'mock-ref') {
    this.links.set(orderCode, { paymentLinkId: `mock-${orderCode}`, status: 'PAID', amountPaid: amount, transactions: [{ reference, amount }] })
  }
  async verify(body: unknown): Promise<VerifiedWebhook> {
    const raw = body as { data?: Record<string, unknown>; signature?: string }
    if (!raw?.data || typeof raw.signature !== 'string') throw new PublicError(401, 'INVALID_SIGNATURE', 'Chữ ký webhook không hợp lệ.')
    const expected = signPayosData(raw.data, mockChecksumKey())
    if (expected !== raw.signature) throw new PublicError(401, 'INVALID_SIGNATURE', 'Chữ ký webhook không hợp lệ.')
    const d = raw.data
    return {
      orderCode: Number(d.orderCode), amount: Number(d.amount), currency: String(d.currency ?? 'VND'),
      paymentLinkId: String(d.paymentLinkId ?? ''), reference: d.reference ? String(d.reference) : undefined,
      code: String(d.code ?? '00'), desc: d.desc ? String(d.desc) : undefined
    }
  }
}

class RealGateway implements PayGateway {
  readonly mock = false
  private client: PayOS
  constructor() {
    this.client = new PayOS({
      clientId: process.env.PAYOS_CLIENT_ID,
      apiKey: process.env.PAYOS_API_KEY,
      checksumKey: process.env.PAYOS_CHECKSUM_KEY
    })
  }
  async create(input: { orderCode: number; amount: number; description: string; returnUrl: string; cancelUrl: string; expiredAt?: number }): Promise<CreatedPaymentLink> {
    const res = await this.client.paymentRequests.create({
      orderCode: input.orderCode, amount: input.amount, description: input.description,
      returnUrl: input.returnUrl, cancelUrl: input.cancelUrl, expiredAt: input.expiredAt
    })
    return { paymentLinkId: res.paymentLinkId, checkoutUrl: res.checkoutUrl, qrCode: res.qrCode, expiredAt: res.expiredAt, status: res.status }
  }
  async get(orderCode: number): Promise<ProviderPaymentLink> {
    const res = await this.client.paymentRequests.get(orderCode)
    return { paymentLinkId: res.id, status: res.status, amountPaid: res.amountPaid, transactions: res.transactions }
  }
  async cancel(orderCode: number): Promise<void> {
    await this.client.paymentRequests.cancel(orderCode, 'Người dùng hủy nạp xu')
  }
  async verify(body: unknown): Promise<VerifiedWebhook> {
    try {
      const data = await this.client.webhooks.verify(body as Parameters<PayOS['webhooks']['verify']>[0])
      return { orderCode: data.orderCode, amount: data.amount, currency: data.currency, paymentLinkId: data.paymentLinkId, reference: data.reference, code: String(data.code), desc: data.desc }
    } catch (error) {
      if (error instanceof PublicError) throw error
      throw new PublicError(401, 'INVALID_SIGNATURE', 'Chữ ký webhook không hợp lệ.')
    }
  }
}

let cached: PayGateway | null = null
export function payGateway(): PayGateway {
  if (cached) return cached
  if (payosConfigured()) cached = new RealGateway()
  else if (mockAllowed()) cached = new MockGateway()
  else throw new PublicError(503, 'PAYOS_NOT_CONFIGURED', 'Thanh toán trực tuyến chưa được cấu hình.')
  return cached
}
/** Test/dev helper: flip the mock registry to PAID so reconcile settles without a webhook. */
export function mockMarkPaid(orderCode: number | bigint, amount: number, reference?: string): boolean {
  const gateway = payGateway()
  if (!(gateway instanceof MockGateway)) return false
  gateway.markPaid(Number(orderCode), amount, reference)
  return true
}
export function resolveWebOrigin(): string {
  const configured = process.env.PUBLIC_WEB_URL || process.env.PAYOS_RETURN_URL
  if (configured) return configured.replace(/\/$/, '')
  const allowed = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(v => v.trim()).filter(Boolean)
  return (allowed[0] ?? 'http://127.0.0.1:5173').replace(/\/$/, '')
}
