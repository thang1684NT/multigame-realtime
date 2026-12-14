import { expect, test } from '@playwright/test'
import { joinRoom, placeXu } from './helpers'

for (const [slug, name] of [['chess', 'Cờ vua'], ['caro', 'Caro']]) {
  test(`${name}: casual room, live spectator skins and perspectives, fullscreen and Back`, async ({ page, browser }) => {
    test.setTimeout(60000)
    await page.setViewportSize({ width: 1366, height: 900 })
    const opponentContext = await browser.newContext(), viewerContext = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const opponent = await opponentContext.newPage(), viewer = await viewerContext.newPage()
    const errors: string[] = []
    const roomName = `UX ${name} ${Date.now().toString(36)}`
    for (const actor of [page, opponent, viewer]) actor.on('pageerror', error => errors.push(error.message))
    try {
      await page.goto('/games/' + slug)
      await expect(page.locator('.connection-banner')).toHaveCount(0)
      await page.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
      await page.getByLabel('Tên chơi của bạn').fill('An ' + slug)
      await page.getByLabel('Tên phòng', { exact: true }).fill(roomName)
      await page.getByText('Tùy chọn phòng', { exact: true }).click()
      await page.getByRole('combobox', { name: 'Chế độ', exact: true }).click()
      await expect(page.getByRole('option', { name: /Ranked|Xếp hạng/ })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await page.getByRole('dialog').getByRole('button', { name: 'Tạo phòng', exact: true }).click()
      const code = await page.getByTestId('active-room-code').innerText()
      await joinRoom(opponent, code, 'Bình ' + slug)
      await placeXu(page); await placeXu(opponent)
      await page.getByRole('button', { name: /^Bắt đầu/ }).click()
      const host = await (await page.request.get('/api/me')).json()
      const other = await (await opponent.request.get('/api/me')).json()
      await viewer.route('**/api/cosmetics/appearance/*', route => route.fulfill({ json: {
        avatarPath: null, equipped: { BOARD: { id: 'test-board', category: 'BOARD', theme: {
          boardLight: new URL(route.request().url()).pathname.endsWith(host.id) ? '#e1ccff' : '#cff2e0', boardDark: '#706185'
        } } }
      } }))
      await viewer.goto('/games/' + slug)
      await viewer.getByRole('button', { name: 'Xem trận ' + roomName, exact: true }).click()
      await expect(viewer.getByLabel('Vào xem với vai trò khán giả')).toBeChecked()
      await viewer.getByLabel('Tên chơi của bạn').fill('Chi ' + slug)
      await viewer.getByRole('button', { name: 'Vào phòng', exact: true }).click()
      await expect(viewer.getByRole('group', { name: 'Góc nhìn người chơi' })).toBeVisible()
      const grid = viewer.getByRole('grid')
      const first = grid.getByRole('button').first()
      await expect(first).toHaveAttribute('aria-label', slug === 'chess' ? 'a8 r' : 'Ô hàng 1 cột 1')
      const section = viewer.locator(slug === 'chess' ? '.chess-section' : '.caro-section')
      await expect(section).toHaveCSS('--chess-square-light', '#e1ccff')
      await viewer.getByRole('group', { name: 'Góc nhìn người chơi' }).getByRole('button', { name: 'Bình ' + slug, exact: false }).click()
      await expect(first).toHaveAttribute('aria-label', slug === 'chess' ? 'h1 R' : 'Ô hàng 15 cột 15')
      await expect(section).toHaveCSS('--chess-square-light', '#cff2e0')
      expect(other.id).not.toBe(host.id)
      await expect(grid.locator('button:enabled')).toHaveCount(0)
      await expect(viewer.getByRole('button', { name: 'Đầu hàng', exact: true })).toHaveCount(0)
      await expect(viewer.locator('.game-start-effect')).toHaveCount(0)
      await viewer.screenshot({ path: `artifacts/${slug}-spectator-desktop.png`, fullPage: true })
      const boardWidth = (await page.getByRole('grid').boundingBox())!.width
      await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click()
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
      await expect(page.getByRole('button', { name: 'Đầu hàng', exact: true })).toBeVisible()
      expect((await page.getByRole('grid').boundingBox())!.width).toBeGreaterThan(boardWidth)
      await page.screenshot({ path: `artifacts/${slug}-fullscreen-desktop.png`, fullPage: true })
      await page.getByRole('button', { name: 'Thoát toàn màn hình', exact: true }).click()
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)
      await expect(page.getByRole('button', { name: 'Thoát toàn màn hình', exact: true })).toHaveCount(0)
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
      await expect(page).toHaveURL('/games/' + slug)
      await expect(page.locator('.resume-banner')).toBeVisible()
      await page.locator('.resume-banner').click()
      await expect(page.getByTestId('active-room-code')).toHaveText(code)
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
      await expect(page).toHaveURL('/games/' + slug)
      const alternate = slug === 'chess' ? 'caro' : 'chess'
      await page.goto('/games/' + alternate)
      await page.locator('.resume-banner').click()
      await expect(page.getByTestId('active-room-code')).toHaveText(code)
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
      await expect(page).toHaveURL('/games/' + alternate)
      await viewer.getByRole('button', { name: 'Toàn màn hình', exact: true }).click()
      await expect.poll(() => viewer.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
      await viewer.keyboard.press('Escape')
      await expect(viewer.getByRole('button', { name: 'Toàn màn hình', exact: true })).toBeVisible()
      for (const theme of ['dark', 'light']) {
        await viewer.setViewportSize({ width: 375, height: 812 })
        await viewer.evaluate(value => document.documentElement.dataset.theme = value, theme)
        expect(await viewer.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
        await viewer.screenshot({ path: `artifacts/${slug}-spectator-375-${theme}.png`, fullPage: true })
      }
      await viewer.reload()
      await expect(viewer.getByRole('group', { name: 'Góc nhìn người chơi' })).toBeVisible()
      await viewer.getByRole('button', { name: 'Rời phòng', exact: true }).click()
      await expect(viewer).toHaveURL('/games/' + slug)
      expect(errors).toEqual([])
    } finally { await opponentContext.close(); await viewerContext.close() }
  })
}

test('a direct room URL has a safe Back destination and honors spectator links', async ({ page }) => {
  await page.goto('/rooms/ABC123?spectate=1')
  await expect(page.getByLabel('Vào xem với vai trò khán giả')).toBeChecked()
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
  await expect(page).toHaveURL('/')
})
