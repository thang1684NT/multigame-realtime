import { expect, test, type Page } from '@playwright/test'
import type { VirtualDashboard } from '@multigame/contracts/admin'

const url = '/admin/virtual-rooms'
async function dashboard(page: Page): Promise<VirtualDashboard> {
  const response = await page.request.get('/api' + url)
  expect(response.ok()).toBe(true)
  return response.json()
}

async function login(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email hoặc username').fill(process.env.E2E_ADMIN_USERNAME ?? 'e2e_admin')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD ?? 'E2e-admin-password-42')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/dashboard/)
  await page.goto(url)
  await expect(page.getByText('Tổng phòng ảo', { exact: true })).toBeVisible()
}

test('admin edits a virtual room, the player confirms the displayed stake, leaving releases Xu', async ({ page, browser }) => {
  test.setTimeout(65000)
  const player = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const errors: string[] = []
  for (const tab of [page, player]) {
    tab.on('pageerror', error => errors.push(error.message))
    tab.on('response', response => { if (response.status() >= 500) errors.push(response.url()) })
  }
  try {
    await login(page)
    const title = 'Cờ giao lưu ' + Date.now().toString(36)
    await page.getByRole('button', { name: 'Tạo phòng ảo' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Tên phòng').fill(title)
    await dialog.getByLabel('Mức Xu').selectOption('0')
    await dialog.getByLabel('Đồng hồ').selectOption('BLITZ')
    await dialog.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    const row = page.getByRole('article').filter({ hasText: title })
    await expect(row).toBeVisible()
    const room = (await dashboard(page)).rooms.find(item => item.name === title)!
    expect(room).toMatchObject({ clock: 'BLITZ', xuStake: 0, manual: true })
    const edit = row.getByRole('button', { name: 'Sửa phòng ' + room.code })
    await edit.click()
    await dialog.getByLabel('Mức Xu').selectOption('200')
    await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(row).toContainText('200 Xu')
    await player.goto('/')
    await expect(player.locator('.connection-banner')).toHaveCount(0)
    await player.getByRole('button', { name: 'Nhập mã', exact: true }).click()
    await player.getByLabel('Tên chơi của bạn').fill('Hải Anh')
    await player.getByLabel('Mã phòng', { exact: true }).fill(room.code)
    const wallet = async () => (await player.request.get('/api/xu/wallet')).json()
    const before = await wallet()
    await player.getByRole('button', { name: 'Vào phòng', exact: true }).click()
    const confirmation = player.getByRole('dialog').filter({ hasText: /đấu với AI.*200 Xu/ })
    await expect(confirmation).toBeVisible()
    expect(await wallet()).toMatchObject({ balance: before.balance, held: 0 })
    await confirmation.getByRole('button', { name: 'Xác nhận', exact: true }).click()
    await expect(player.getByTestId('active-room-code')).toHaveText(room.code)
    expect(await wallet()).toMatchObject({ balance: before.balance - 200, held: 200 })
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click()
    await expect(edit).toBeDisabled()
    await expect(row).toContainText('1 người · 1 AI')
    await player.getByRole('button', { name: 'Rời phòng', exact: true }).click()
    await expect.poll(wallet).toMatchObject({ balance: before.balance, held: 0 })
    await expect.poll(async () => (await dashboard(page)).rooms.some(item => item.id === room.id)).toBe(false)
    expect(errors).toEqual([])
  } finally { await player.close() }
})

test('375px admin creates a profile, saves dynamic targets and sees bot finance without horizontal scroll', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page)
  const initial = (await dashboard(page)).config
  const checkWidth = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await checkWidth()
  try {
    await page.getByRole('tab', { name: 'Hồ sơ AI' }).click()
    await page.getByRole('button', { name: 'Thêm hồ sơ AI' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Tên AI').fill('Kỳ thủ Trúc')
    await dialog.getByRole('button', { name: 'Thêm hồ sơ', exact: true }).click()
    await expect(page.getByRole('article', { name: 'Hồ sơ Kỳ thủ Trúc' })).toBeVisible()
    await checkWidth()
    await page.getByRole('tab', { name: 'Cấu hình tự động' }).click()
    await page.getByRole('spinbutton', { name: 'Phòng chờ', exact: true }).fill('2')
    await page.getByRole('button', { name: 'Lưu cấu hình' }).click()
    await expect.poll(async () => (await dashboard(page)).rooms.filter(room => !room.manual && !room.botVsBot && room.game === 'CHESS').length).toBe(2)
    await checkWidth()
    await page.reload()
    await page.getByRole('tab', { name: 'Hồ sơ AI' }).click()
    await expect(page.getByRole('article', { name: 'Hồ sơ Kỳ thủ Trúc' })).toBeVisible()
    await page.getByRole('tab', { name: 'Tài chính & lịch sử' }).click()
    await expect(page.getByRole('heading', { name: 'Giới hạn cấp Xu cho bot' })).toBeVisible()
    await checkWidth()
  } finally {
    const { config } = await dashboard(page)
    if (config.revision !== initial.revision) {
      const saved = await page.request.put('/api' + url + '/config', { data: { ...initial, revision: config.revision } })
      expect(saved.ok()).toBe(true)
    }
  }
})
