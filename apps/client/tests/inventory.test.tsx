import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { SkinCategory, SkinInventory, SkinItem } from '@multigame/contracts/cosmetics'
import CosmeticsPage from '../src/features/cosmetics'
import { CATEGORIES } from '../src/features/cosmetics/constants'
import { platformApi } from '../src/services/api'
import { useAppStore } from '../src/stores/app.store'

vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))
vi.mock('../src/features/cosmetics/components/SkinPreview', () => ({ SkinPreview: () => <div>Board preview</div> }))
let data: SkinInventory, fail = false
const clients: QueryClient[] = []
function setup() {
  data = { balance: 100, equipped: {}, items: CATEGORIES.map((category, index) => ({
    skin: { id: `skin-${index}`, category, name: `Sakura ${category}`, collection: 'Sakura', theme: {}, rarity: 'EPIC', sortOrder: index } as SkinItem,
    acquiredAt: '2026-12-12', paid: 0
  })) }
  useAppStore.setState({ account: { id: 'viewer', username: 'viewer', displayName: 'Viewer', isGuest: false }, sessionReady: true })
  vi.mocked(platformApi).mockImplementation(async (path, body) => {
    if (path === '/cosmetics/inventory') return structuredClone(data) as never
    if (path === '/cosmetics/loadout') {
      if (fail) throw new Error('Không lưu được trang bị')
      for (const change of (body as { items: { category: SkinCategory; skinId: string | null }[] }).items) {
        if (change.skinId === null) delete data.equipped[change.category]
        else data.equipped[change.category] = data.items.find(entry => entry.skin.id === change.skinId)!.skin
      }
      return structuredClone(data.equipped) as never
    }
    throw new Error('Unexpected API: ' + path)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  clients.push(client)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/shop?view=inventory']}><CosmeticsPage /></MemoryRouter></QueryClientProvider>)
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.resetAllMocks(); fail = false; useAppStore.setState({ account: null, sessionReady: false }) })

it('shows all skin categories together and equips or removes directly from a card', async () => {
  setup()
  const card = await screen.findByRole('article', { name: 'Sakura PLAYER_FRAME' })
  expect(screen.getAllByRole('article', { name: /^Sakura / })).toHaveLength(CATEGORIES.length)
  expect(screen.queryByText('Board preview')).not.toBeInTheDocument()
  fireEvent.click(within(card).getByRole('button', { name: 'Trang bị', exact: true }))
  await waitFor(() => expect(within(card).getByRole('button', { name: 'Tháo' })).toBeEnabled())
  expect(platformApi).toHaveBeenCalledWith('/cosmetics/loadout', { items: [{ category: 'PLAYER_FRAME', skinId: 'skin-6' }] }, 'PUT')
  fireEvent.click(within(card).getByRole('button', { name: 'Tháo' }))
  await waitFor(() => expect(within(card).getByRole('button', { name: 'Trang bị', exact: true })).toBeEnabled())
})

it('equips a whole collection in one request even with a category filter, then resets all slots', async () => {
  setup()
  await screen.findByRole('article', { name: 'Sakura BOARD' })
  fireEvent.click(screen.getByRole('button', { name: 'Quân cờ 1' }))
  expect(screen.queryByRole('article', { name: 'Sakura BOARD' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Trang bị cả bộ' }))
  await waitFor(() => expect(screen.getByText(`${CATEGORIES.length}/${CATEGORIES.length}`)).toBeInTheDocument())
  const mutations = vi.mocked(platformApi).mock.calls.filter(call => call[0] === '/cosmetics/loadout')
  expect(mutations).toHaveLength(1)
  expect(mutations[0][1]).toEqual({ items: data.items.map(entry => ({ category: entry.skin.category, skinId: entry.skin.id })) })
  fireEvent.click(screen.getByRole('button', { name: 'Về mặc định' }))
  await waitFor(() => expect(screen.getByText(`0/${CATEGORIES.length}`)).toBeInTheDocument())
  expect(Object.keys(data.equipped)).toHaveLength(0)
})

it('keeps the existing loadout on save failure and lets users retry', async () => {
  setup(); fail = true
  const card = await screen.findByRole('article', { name: 'Sakura BOARD' })
  fireEvent.click(within(card).getByRole('button', { name: 'Trang bị', exact: true }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Không lưu được trang bị')
  expect(screen.getByText(`0/${CATEGORIES.length}`)).toBeInTheDocument()
  fail = false
  fireEvent.click(within(card).getByRole('button', { name: 'Trang bị', exact: true }))
  await waitFor(() => expect(within(card).getByRole('button', { name: 'Tháo' })).toBeEnabled())
})

it('searches across categories and clears filters to recover the full inventory', async () => {
  setup()
  await screen.findByRole('article', { name: 'Sakura BOARD' })
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong túi đồ' }), { target: { value: 'Sakura PLAYER_FRAME' } })
  expect(screen.getAllByRole('article', { name: /^Sakura / })).toHaveLength(1)
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong túi đồ' }), { target: { value: 'not-found' } })
  fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
  expect(screen.getAllByRole('article', { name: /^Sakura / })).toHaveLength(CATEGORIES.length)
})
