import { expect, test, type Page } from '@playwright/test'

// Test-only admin bootstrapped by the E2E API server (see playwright.config.ts); never a real account.
const adminUsername = process.env.E2E_ADMIN_USERNAME ?? 'e2e_admin'
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? 'E2e-admin-password-42'
const playerPassword = 'E2e-player-password-42'

async function adminLogin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email hoặc username').fill(adminUsername)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(adminPassword)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/dashboard/)
}
async function seedPlayer(page: Page) {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
  const username = 'e2e_b2_' + suffix
  const created = await page.request.post('/api/admin/users', {
    data: { username, displayName: 'B2 ' + suffix, password: playerPassword, role: 'PLAYER' }
  })
  expect(created.status()).toBe(200)
  return { ...((await created.json()) as { id: string; displayName: string }), username }
}

test('an admin announcement reaches players live and can be dismissed', async ({ page, browser }) => {
  await adminLogin(page)
  const player = await browser.newPage()
  await player.goto('/')
  const text = 'Thông báo E2E ' + Date.now().toString(36)
  await page.goto('/admin/notices')
  await page.getByLabel('Nội dung thông báo').fill(text)
  await page.getByLabel('Mức độ').selectOption('WARNING')
  await page.getByRole('button', { name: 'Gửi thông báo' }).click()
  await expect(page.getByText('Đã gửi thông báo tới người chơi.')).toBeVisible()
  // Pushed over the socket without reloading the player's page.
  await expect(player.getByText(text)).toBeVisible()
  await player.getByRole('button', { name: 'Ẩn thông báo này' }).first().click()
  await expect(player.getByText(text)).toHaveCount(0)
  // End it so other tests start clean.
  await page.getByRole('listitem').filter({ hasText: text }).getByRole('button', { name: 'Kết thúc' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: text }).getByText('Đã kết thúc')).toBeVisible()
  await player.close()
})

test('a role change asks for the admin password again before it is applied', async ({ page }) => {
  await adminLogin(page)
  const target = await seedPlayer(page)
  await page.goto('/admin/users/' + target.id)
  await page.getByRole('button', { name: 'Đổi vai trò' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Vai trò mới').selectOption('MODERATOR')
  await dialog.getByLabel(/Lý do/).fill('E2E kiểm tra xác nhận mật khẩu')
  await dialog.getByRole('button', { name: 'Xác nhận' }).click()
  const stepUp = page.getByRole('dialog', { name: 'Xác nhận bằng mật khẩu' })
  await expect(stepUp).toBeVisible()
  await stepUp.getByLabel('Mật khẩu').fill('wrong-password')
  await stepUp.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(stepUp.getByRole('alert')).toHaveText('Mật khẩu không đúng.')
  await stepUp.getByLabel('Mật khẩu').fill(adminPassword)
  await stepUp.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByText('Đã cập nhật người dùng.')).toBeVisible()
  await expect(page.locator('.admin-role')).toHaveText('Điều hành viên')
})

test('a banned player sees the reason, appeals, and an accepted appeal lets them back in', async ({ page, browser }) => {
  await adminLogin(page)
  const target = await seedPlayer(page)
  expect((await page.request.post(`/api/admin/users/${target.id}/ban`, { data: { days: 3, reason: 'E2E spam phòng chờ' } })).status()).toBe(200)

  const player = await browser.newPage()
  const signIn = async () => {
    await player.goto('/login')
    await player.getByLabel('Email hoặc username').fill(target.username)
    await player.getByLabel('Mật khẩu', { exact: true }).fill(playerPassword)
    await player.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  }
  await signIn()
  const panel = player.getByRole('region', { name: 'Tài khoản đang bị khóa' })
  await expect(panel).toContainText('E2E spam phòng chờ')
  await panel.getByLabel(/Gửi kháng cáo/).fill('Tôi bị khóa nhầm, xin quản trị viên xem lại.')
  await panel.getByRole('button', { name: 'Gửi kháng cáo' }).click()
  await expect(panel.getByRole('status')).toContainText('đang chờ quản trị viên')

  await page.goto('/admin/appeals')
  const row = page.getByRole('row', { name: new RegExp(target.displayName) })
  await row.getByRole('button', { name: 'Xem / xử lý' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ghi chú gửi người chơi').fill('Đã xác minh, mở khóa')
  await dialog.getByRole('button', { name: 'Chấp nhận và mở khóa' }).click()
  await expect(page.getByText('Đã chấp nhận kháng cáo và mở khóa.')).toBeVisible()

  await page.goto('/admin/users/' + target.id)
  const history = page.getByRole('region', { name: 'Lịch sử khóa' })
  await expect(history.getByText('Khóa 3 ngày')).toBeVisible()
  await expect(history.getByText('Mở khóa', { exact: true })).toBeVisible()

  await signIn()
  await expect(player).not.toHaveURL(/\/login/)
  await player.close()
})

test('the chat log page works for staff and has no horizontal scroll at 375px', async ({ page }) => {
  await adminLogin(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/admin/chat')
  await expect(page.getByRole('heading', { name: 'Log chat', exact: true })).toBeVisible()
  await expect(page.getByText(/Nhập mã phòng/)).toBeVisible()
  await page.getByLabel('Mã phòng').fill('ZZZZZZ')
  await page.getByRole('button', { name: 'Xem log' }).click()
  await expect(page.getByText('Không có tin nhắn nào')).toBeVisible()
  for (const path of ['/admin/chat?roomCode=ZZZZZZ', '/admin/appeals', '/admin/notices']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})
