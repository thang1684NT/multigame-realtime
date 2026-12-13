import { expect, test } from '@playwright/test'
import { createRoom, joinRoom, placeXu } from './helpers'
test('room templates CRUD, synchronized Caro, result effects and automatic two-player rematch', async ({
  page,
  browser
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const title = 'E2E ' + Date.now()
  await page.goto('/templates')
  await page.getByRole('button', { name: 'Tạo mẫu phòng', exact: true }).click()
  await page.getByLabel('Tên phòng', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Lưu mẫu phòng', exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Xóa mẫu ' + title, exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0)
  const code = await createRoom(page, 'Caro', 'Khánh Hòa', title),
    context = await browser.newContext(),
    second = await context.newPage()
  try {
    await joinRoom(second, code, 'Minh Anh')
    await expect(page.getByRole('list', { name: 'Danh sách thành viên' })).toContainText('Minh Anh')
    await placeXu(page); await placeXu(second)
    await page.getByRole('button', { name: /^Bắt đầu caro/ }).click()
    await expect(second.getByRole('grid', { name: 'Bàn cờ Caro 15 nhân 15' })).toBeVisible()
    await expect(page.locator('.game-start-effect')).toHaveCount(0, { timeout: 6000 })
    const board = page.getByRole('grid', { name: 'Bàn cờ Caro 15 nhân 15' })
    const boardBounds = (await board.boundingBox())!
    const left = (await page.locator('.arena-players .player-tile').first().boundingBox())!
    const right = (await page.locator('.arena-players .player-tile').last().boundingBox())!
    expect(left.x + left.width).toBeLessThan(boardBounds.x)
    expect(right.x).toBeGreaterThan(boardBounds.x + boardBounds.width)
    await page.screenshot({ path: 'docs/ui/qa/caro-arena-dark-1366.png' })
    for (const width of [1024, 900, 375]) {
      await page.setViewportSize({ width, height: 812 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    }
    await page.screenshot({ path: 'docs/ui/qa/caro-arena-dark-375.png', fullPage: true })
    await page.setViewportSize({ width: 1366, height: 768 })
    for (let col = 1; col <= 5; col++) {
      await page.getByRole('button', { name: 'Ô hàng 1 cột ' + col, exact: true }).click()
      await expect(
        second.getByRole('button', { name: 'Ô hàng 1 cột ' + col + ' (X)', exact: true })
      ).toBeVisible()
      if (col < 5) {
        await second.getByRole('button', { name: 'Ô hàng 2 cột ' + col, exact: true }).click()
        await expect(
          page.getByRole('button', { name: 'Ô hàng 2 cột ' + col + ' (O)', exact: true })
        ).toBeVisible()
      }
    }
    await expect(page.getByRole('heading', { name: 'Bạn thắng rồi!', exact: true })).toBeVisible()
    await expect(
      second.getByRole('heading', { name: 'Bạn đã thua ván này', exact: true })
    ).toBeVisible()
    await placeXu(page); await placeXu(second)
    await second
      .locator('.match-result')
      .getByRole('button', { name: 'Sẵn sàng chơi lại', exact: true })
      .click()
    await expect(
      second
        .locator('.match-result')
        .getByRole('button', { name: 'Đã sẵn sàng · Hủy', exact: true })
    ).toBeVisible()
    await page
      .locator('.match-result')
      .getByRole('button', { name: 'Sẵn sàng chơi lại', exact: true })
      .click()
    await expect(page.locator('.match-result')).toHaveCount(0)
    await expect(second.locator('.match-result')).toHaveCount(0)
    await expect(page.locator('.scoreboard-score strong').first()).toHaveText('1')
    await expect(second.getByRole('button', { name: 'Ô hàng 1 cột 1', exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})
