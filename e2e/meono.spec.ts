import { expect, test, type Page } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const hand = (page: Page) => page.getByRole('group', { name: 'Tay bài của bạn' })
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)

test('Mèo Nổ · lobby, four bots, guide and a mobile turn', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Chơi Mèo Nổ' }).click()
  await expect(page).toHaveURL(/\/games\/meo-no$/)
  await expect(button(page, 'Đấu với bot')).toBeEnabled()
  await page.locator('.mn-hub').screenshot({ path: info.outputPath('hub.png') })
  await page.setViewportSize({ width: 375, height: 812 })
  await fits(page)
  await button(page, 'Luật chơi và 13 loại bài').click()
  await expect(page.locator('.mn-catalog img')).toHaveCount(13)
  await expect.poll(() => page.locator('.mn-catalog img').evaluateAll(imgs => imgs.every(el => (el as HTMLImageElement).naturalWidth > 0))).toBe(true)
  await page.keyboard.press('Escape')
  await page.getByLabel('Số bot').selectOption('4')
  await page.getByRole('radio', { name: 'Khó' }).check()
  await button(page, 'Đấu với bot').click()
  await expect(page.getByLabel('Người chơi trong phòng').locator('li')).toHaveCount(5)
  await button(page, 'Bắt đầu ván Mèo Nổ').click()
  await expect(hand(page).locator('button')).toHaveCount(8)
  await expect(button(page, 'Rút và kết thúc lượt')).toBeEnabled({ timeout: 10000 })
  await fits(page)
  await page.locator('.mn-room').screenshot({ path: info.outputPath('five-mobile.png') })
  await button(page, 'Rút và kết thúc lượt').click()
  await expect(page.locator('.mn-event')).toContainText('rút')
  if (await button(page, 'Dùng Gỡ Bom').isVisible()) {
    await button(page, 'Dùng Gỡ Bom').click()
    await button(page, 'Giấu Mèo Nổ').click()
  }
  await expect.poll(() => page.locator('.mn-seats .mn-seat').first().getAttribute('aria-current')).toBeNull()
  await expect.poll(() => page.locator('.mn-event').innerText(), { timeout: 10000 }).not.toMatch(/đã giấu lại|^Khách .* rút/)
  await button(page, 'Rời phòng').click()
  await button(page, 'Xác nhận').click()
  await expect(page).toHaveURL(/\/games\/meo-no$/)
})

test('Mèo Nổ · two browsers play through the last survivor and rematch after reload', async ({ page, browser }, info) => {
  test.setTimeout(110000)
  const other = await browser.newContext({ viewport: { width: 375, height: 812 } })
  try {
    const guest = await other.newPage()
    const code = await createRoom(page, 'Mèo Nổ', 'Sen Cam', 'Đêm mèo')
    await joinRoom(guest, code, 'Sen Bơ')
    await button(page, 'Bắt đầu ván Mèo Nổ').click()
    await expect(button(page, 'Rút và kết thúc lượt')).toBeEnabled({ timeout: 10000 })
    const before = await hand(guest).locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('alt')))
    expect(before).toHaveLength(8)
    await guest.reload()
    await expect(hand(guest).locator('button')).toHaveCount(8)
    expect(await hand(guest).locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('alt')))).toEqual(before)
    await page.locator('.mn-room').screenshot({ path: info.outputPath('duel.png') })
    let actor = page
    for (let turn = 0; turn < 42; turn++) {
      const draw = button(actor, 'Rút và kết thúc lượt')
      await expect(draw).toBeEnabled()
      await draw.click()
      await expect(draw).toHaveCount(0)
      if (await actor.locator('.mn-end').count()) break
      if (await button(actor, 'Dùng Gỡ Bom').count()) {
        await button(actor, 'Dùng Gỡ Bom').click()
        await button(actor, 'Giấu Mèo Nổ').click()
      }
      actor = actor === page ? guest : page
    }
    await expect(guest.locator('.mn-end')).toBeVisible()
    await expect(page.locator('.mn-end')).toBeVisible()
    await fits(guest)
    await button(guest, 'Chơi lại').click()
    await button(page, 'Chơi lại').click()
    await expect(hand(page).locator('button')).toHaveCount(8)
    await button(guest, 'Rời phòng').click()
    await button(guest, 'Xác nhận').click()
    await expect(page.locator('.mn-end')).toBeVisible()
    await button(page, 'Về sảnh Mèo Nổ').click()
    await page.goto('/history?game=MEONO')
    await expect(page.locator('.history-row').first()).toContainText('Mèo Nổ')
  } finally { await other.close() }
})
