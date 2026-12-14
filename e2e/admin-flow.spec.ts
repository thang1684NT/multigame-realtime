import { expect, test } from '@playwright/test'

// Test-only admin bootstrapped by the E2E API server (see playwright.config.ts); never a real account.
const adminUsername = process.env.E2E_ADMIN_USERNAME ?? 'e2e_admin'
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? 'E2e-admin-password-42'

test('admin logs in, finds a player, bans and unbans them, and sees both actions in the audit', async ({ page }) => {
  await page.goto('/admin/login')
  await page.getByLabel('Email hoặc username').fill(adminUsername)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(adminPassword)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()

  await expect(page).toHaveURL(/\/admin\/dashboard/)
  await expect(page.getByRole('heading', { name: 'Tổng quan hệ thống' })).toBeVisible()
  await expect(page.getByText('Tài khoản đăng ký')).toBeVisible()
  await expect(page.getByText(/Không tải được/)).toHaveCount(0)

  // Seed a player through the admin API with the logged-in session.
  const suffix = Date.now().toString(36)
  const username = 'e2e_player_' + suffix
  const displayName = 'E2E ' + suffix
  const created = await page.request.post('/api/admin/users', {
    data: { username, displayName, password: 'E2e-player-password-42', role: 'PLAYER' }
  })
  expect(created.status()).toBe(200)
  const player = (await created.json()) as { id: string }

  await page.goto('/admin/users')
  const filteredUsers = page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.pathname === '/api/admin/users' && url.searchParams.get('q') === username && response.status() === 200
  })
  await page.getByRole('textbox', { name: 'Tìm người dùng' }).fill(username)
  await filteredUsers
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(2)
  const row = page.getByRole('row', { name: new RegExp(displayName) })
  await expect(row).toBeVisible()
  await expect(row).toContainText('Ngoại tuyến')

  const menu = row.getByRole('button', { name: 'Thao tác với ' + displayName })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Khóa tài khoản' }).click()
  const banDialog = page.getByRole('dialog')
  await banDialog.getByLabel('Thời hạn').selectOption('7')
  await banDialog.getByLabel('Lý do').fill('E2E kiểm tra khóa tài khoản')
  await banDialog.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(banDialog).toBeHidden()
  await expect(row).toContainText('Đang khóa')

  await menu.click()
  await page.getByRole('menuitem', { name: 'Mở khóa' }).click()
  const unbanDialog = page.getByRole('dialog')
  await unbanDialog.getByLabel('Lý do').fill('E2E kiểm tra mở khóa')
  await unbanDialog.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(unbanDialog).toBeHidden()
  await expect(row).toContainText('Ngoại tuyến')

  await page.goto('/admin/audit?targetId=' + player.id)
  const entries = page.getByRole('row').filter({ hasText: 'Khóa/mở khóa tài khoản' })
  await expect(entries).toHaveCount(2)
})

test('a moderator can use moderation pages but is blocked from admin-only pages', async ({ page, browser }) => {
  // Create the moderator through the admin API; it only exists in the throwaway E2E SQLite database.
  await page.goto('/admin/login')
  await page.getByLabel('Email hoặc username').fill(adminUsername)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(adminPassword)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/dashboard/)
  const suffix = Date.now().toString(36)
  const modUsername = 'e2e_mod_' + suffix
  const modPassword = 'E2e-moderator-password-42'
  const unconfirmed = await page.request.post('/api/admin/users', {
    data: { username: modUsername, displayName: 'E2E Mod ' + suffix, password: modPassword, role: 'MODERATOR' }
  })
  expect(unconfirmed.status()).toBe(403)
  expect((await unconfirmed.json()).code).toBe('STEP_UP_REQUIRED')
  const confirmation = await page.request.post('/api/admin/step-up', { data: { password: adminPassword } })
  expect(confirmation.ok()).toBe(true)
  const created = await page.request.post('/api/admin/users', {
    data: { username: modUsername, displayName: 'E2E Mod ' + suffix, password: modPassword, role: 'MODERATOR' }
  })
  expect(created.status()).toBe(200)

  const context = await browser.newContext()
  const mod = await context.newPage()
  await mod.goto('/admin/login')
  await mod.getByLabel('Email hoặc username').fill(modUsername)
  await mod.getByLabel('Mật khẩu', { exact: true }).fill(modPassword)
  await mod.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(mod).toHaveURL(/\/admin\/dashboard/)

  await mod.goto('/admin/reports')
  await expect(mod.getByRole('heading', { name: 'Báo cáo vi phạm' })).toBeVisible()
  for (const path of ['/admin/settings', '/admin/wallets', '/admin/games', '/admin/skins']) {
    await mod.goto(path)
    await expect(mod.getByText('Chức năng này chỉ dành cho quản trị viên.')).toBeVisible()
  }
  // The server refuses too, independently of the UI.
  expect((await mod.request.get('/api/admin/config')).status()).toBe(403)
  expect((await mod.request.get('/api/admin/export/users')).status()).toBe(403)
  await context.close()
})
