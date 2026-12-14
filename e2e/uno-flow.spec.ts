import { expect, test, type Page } from '@playwright/test'
import { createRoom, joinRoom, placeXu } from './helpers'

async function avatarPath(page: Page) {
  return page.evaluate(async () => {
    const { useAppStore } = await import('/src/stores/app.store.ts')
    return '/api/media/' + useAppStore.getState().account?.avatarUrl
  })
}

test('two players start a MỘT! round with private hands', async ({ page, browser }) => {
  const context = await browser.newContext()
  const guest = await context.newPage()
  try {
    // The SQLite server has no cloud image credentials. Keep the actual account and appearance requests.
    for (const client of [page, guest]) {
      await client.route('**/api/media/multigame/avatars/**', route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16"/></svg>'
      }))
    }
    const code = await createRoom(page, 'MỘT!', 'Uno Host', 'Phong MOT browser')
    await joinRoom(guest, code, 'Uno Guest')
    const [hostAvatar, guestAvatar] = await Promise.all([avatarPath(page), avatarPath(guest)])
    await expect(page.getByLabel('Người chơi trong phòng').locator('.avatar img')).toHaveCount(2)
    await placeXu(page)
    await page.getByRole('button', { name: /^Bắt đầu/ }).click()

    const table = page.getByLabel('Bàn chơi MỘT!')
    await expect(table).toBeVisible()
    await expect(page.getByRole('group', { name: 'Tay bài của bạn' }).locator('.uno-card')).toHaveCount(7)
    await expect(guest.getByRole('group', { name: 'Tay bài của bạn' }).locator('.uno-card')).toHaveCount(7)
    // Opponent appears as face-down backs, never as readable card buttons.
    await expect(guest.locator('.uno-seat-backs img').first()).toBeVisible()
    await expect(table).toContainText('lá trên tay')
    await expect(table.locator('.uno-now .avatar img')).toHaveAttribute('src', hostAvatar)
    await expect(table.locator('.uno-seat .avatar img')).toHaveAttribute('src', guestAvatar)
    await expect(guest.locator('.uno-seat .avatar img')).toHaveAttribute('src', hostAvatar)
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 812 })
      await expect(table.locator('.uno-now .avatar img')).toBeInViewport()
      await expect(table.locator('.uno-seat .avatar img')).toBeInViewport()
      const call = table.getByRole('button', { name: 'Hô MỘT!' })
      await expect(call).toHaveText('MỘT!')
      await expect(call.locator('img')).toHaveCount(0)
      await expect(call).toBeInViewport()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    await page.getByRole('button', { name: 'Rời phòng', exact: true }).click()
    await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
    await expect(page).toHaveURL(/\/games\/mot$/)
    await expect(page.locator('.mot-practice')).toBeVisible()
    await expect(guest.getByRole('link', { name: 'Về sảnh MỘT!' })).toHaveAttribute('href', '/games/mot')
  } finally {
    await context.close()
  }
})

test('MỘT! redirects legacy links and returns from the waiting room to the same hub', async ({ page }) => {
  await page.goto('/games/uno?mode=ranked')
  await expect(page).toHaveURL(/\/games\/mot\?mode=ranked$/)
  await page.goto('/games/mot')
  await page.getByRole('button', { name: /Đấu với bot/ }).click()
  await expect(page.locator('.uno-wait')).toBeVisible()
  await page.getByRole('button', { name: 'Rời phòng', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page).toHaveURL(/\/games\/mot$/)
  await expect(page.getByRole('button', { name: /Đấu với bot/ })).toBeEnabled()
})

test('practice room with a bot starts only from the host start button', async ({ page }) => {
  // Hub practice lands in the waiting room (bot already added, nobody ready):
  // even after the bot readies itself and the host pre-readies, the round
  // must not auto-start — only the host's Bắt đầu press enters the game.
  await page.goto('/games/mot')
  await expect(page.locator('.mot-practice')).toBeVisible()
  const practiceButton = page.getByRole('button', { name: /Đấu với bot/ })
  await expect(practiceButton).toBeEnabled()
  await practiceButton.click()
  await expect(page.locator('.uno-wait')).toBeVisible()
  await page.getByRole('button', { name: /^Sẵn sàng/ }).click()
  await expect(page.getByRole('button', { name: /Bắt đầu/ })).toBeVisible({ timeout: 10000 })
  await page.waitForTimeout(3500)
  await expect(page.locator('.uno-wait')).toBeVisible()
  await expect(page.getByLabel('Bàn chơi MỘT!')).toHaveCount(0)
  await page.getByRole('button', { name: /^Bắt đầu/ }).click()
  await expect(page.getByLabel('Bàn chơi MỘT!')).toBeVisible()
})

test('MỘT! room has no horizontal scroll at 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await createRoom(page, 'MỘT!', 'Uno Mobile', 'Phong MOT mobile')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true)
})
