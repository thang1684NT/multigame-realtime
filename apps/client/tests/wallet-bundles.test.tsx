import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { SkinBundle } from '@multigame/contracts/cosmetics'
import WalletPage from '../src/features/wallet'
import CosmeticsPage from '../src/features/cosmetics'
import { platformApi } from '../src/services/api'
import { useAppStore } from '../src/stores/app.store'

vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))
vi.mock('../src/features/cosmetics/components/SkinPreview', () => ({ SkinPreview: () => <div>Chess board preview</div> }))
const clients: QueryClient[] = []

const bundleItems = ['BOARD', 'PIECES', 'MOVE_EFFECT', 'CAPTURE_EFFECT', 'SOUND', 'BOARD_FRAME', 'PLAYER_FRAME'].map((category, i) => ({
  id: `item-${i}`, slug: `item-${i}`, name: `Phần ${category}`, description: '', game: 'CHESS', category,
  rarity: 'EPIC', price: 57, active: true, featured: true, sellIndividually: false, previewImage: null,
  collection: 'Test', theme: {}, sortOrder: i, createdAt: '2026-12-12', updatedAt: '2026-12-12'
})) as unknown as SkinBundle['items']
const bundle: SkinBundle = {
  id: 'bundle-1', slug: 'test', game: 'CHESS', name: 'Bộ Kiểm Thử', description: 'Mô tả bộ',
  rarity: 'EPIC', price: 400, version: 1, active: true, previewImage: null, sortOrder: 0,
  items: bundleItems, owned: false, ownedCount: 4, missingCount: 3, completionPrice: 172, equipped: false,
  createdAt: '2026-12-12', updatedAt: '2026-12-12'
}
let balance = 100

function setupWallet() {
  useAppStore.setState({ account: { id: 'viewer', username: 'viewer', displayName: 'Viewer', isGuest: false }, sessionReady: true })
  vi.mocked(platformApi).mockImplementation(async (path) => {
    if (path === '/cosmetics/inventory') return { balance, items: [], equipped: {} } as never
    if (path === '/payments/packages') return { packages: [{ id: 'pkg-1', slug: 'vnd-10000', name: '10.000đ · 80 xu', amountVnd: 10000, coins: 80, version: 1, active: true, sortOrder: 0 }], enabled: true } as never
    if (path.startsWith('/payments/topups?')) return { items: [] } as never
    if (path === '/cosmetics/wallet?pageSize=20') return { items: [] } as never
    if (path === '/xu/wallet') return { balance: 1000, held: 0, xuPerVang: 1000, newbieGrant: 1000, dailyGrant: 1000 } as never
    if (path === '/xu/ledger?pageSize=20') return { items: [], total: 0, page: 1, pageSize: 20, pageCount: 0 } as never
    if (path === '/payments/topups') return { id: 'order-1', orderCode: '123', amountVnd: 10000, coins: 80, status: 'PENDING', checkoutUrl: 'http://127.0.0.1:5173/wallet?mockPay=1&orderCode=123', qrCode: null, expiresAt: null, paidAt: null, creditedAt: null, createdAt: '2026-12-12' } as never
    if (path === '/payments/topups/order-1/simulate') { balance = 180; return { result: 'CREDITED', order: { id: 'order-1', orderCode: '123', amountVnd: 10000, coins: 80, status: 'PAID', checkoutUrl: null, qrCode: null, expiresAt: null, paidAt: '2026-12-12', creditedAt: '2026-12-12', createdAt: '2026-12-12' } } as never }
    throw new Error('Unexpected API: ' + path)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  clients.push(client)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/wallet']}><WalletPage /></MemoryRouter></QueryClientProvider>)
}

function setupShop() {
  balance = 500
  useAppStore.setState({ account: { id: 'viewer', username: 'viewer', displayName: 'Viewer', isGuest: false }, sessionReady: true })
  vi.mocked(platformApi).mockImplementation(async (path, body) => {
    if (path === '/cosmetics/inventory') return { balance, items: [], equipped: {} } as never
    if (path.startsWith('/cosmetics/bundles?')) return { bundles: [bundle] } as never
    if (path === '/cosmetics/bundles/bundle-1/quote') return { bundleId: 'bundle-1', listPrice: 400, discount: 228, payable: 172, alreadyOwnedCount: 4, missingCount: 3, balance: 500, missingCoins: 0, owned: false, expiresInSeconds: 300 } as never
    if (path === '/cosmetics/bundles/bundle-1/purchase') { balance = 328; return { alreadyOwned: false, paid: 172, balance: 328 } as never }
    if (path === '/cosmetics/catalog?pageSize=100') return { items: [], total: 0, page: 1, pageSize: 100 } as never
    throw new Error('Unexpected API: ' + path + JSON.stringify(body ?? {}))
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  clients.push(client)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/shop?game=CHESS']}><CosmeticsPage /></MemoryRouter></QueryClientProvider>)
}

afterEach(() => { clients.splice(0).forEach(c => c.clear()); vi.resetAllMocks(); balance = 100; useAppStore.setState({ account: null, sessionReady: false }) })

it('creates a top-up order from a package and shows the pending payment state', async () => {
  setupWallet()
  fireEvent.click(await screen.findByRole('button', { name: /Nạp 80 Vàng/ }))
  expect(await screen.findByText('Chờ thanh toán')).toBeInTheDocument()
  expect(platformApi).toHaveBeenCalledWith('/payments/topups', expect.objectContaining({ packageId: 'pkg-1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Mô phỏng thanh toán hoàn tất' }))
  await waitFor(() => expect(screen.getByText('Đã thanh toán và cộng Vàng')).toBeInTheDocument())
})

it('shows bundle shop with completion price and purchases the whole bundle', async () => {
  setupShop()
  expect((await screen.findAllByText('Bộ Kiểm Thử')).length).toBeGreaterThan(0)
  expect(screen.getByText('Bộ này gồm')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Mua cả bộ · 172 Vàng/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận mua' }))
  await waitFor(() => expect(platformApi).toHaveBeenCalledWith('/cosmetics/bundles/bundle-1/purchase', expect.objectContaining({ requestId: expect.any(String) })))
})
