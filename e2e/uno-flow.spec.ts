import { expect, test } from '@playwright/test'
import { createRoom, joinRoom, placeXu } from './helpers'

test('two players start a MỘT! round with private hands', async ({ page, browser }) => {
  const context = await browser.newContext()
  const guest = await context.newPage()
  try {
    const code = await createRoom(page, 'MỘT!', 'Uno Host', 'Phong MOT browser')
    await joinRoom(guest, code, 'Uno Guest')
    await placeXu(page)
    await page.getByRole('button', { name: /^Bắt đầu/ }).click()

    const table = page.getByLabel('Bàn chơi MỘT!')
    await expect(table).toBeVisible()
    await expect(page.getByRole('group', { name: 'Tay bài của bạn' }).locator('.uno-card')).toHaveCount(7)
    await expect(guest.getByRole('group', { name: 'Tay bài của bạn' }).locator('.uno-card')).toHaveCount(7)
    // Opponent appears as face-down backs, never as readable card buttons.
    await expect(guest.locator('.uno-seat-backs img').first()).toBeVisible()
    await expect(table).toContainText('lá trên tay')
  } finally {
    await context.close()
  }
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
