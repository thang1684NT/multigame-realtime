import { expect, test, type Page } from '@playwright/test'
import { choose, createRoom, joinRoom, placeXu } from './helpers'

async function expectBoardFits(page: Page) {
  const grid = page.getByRole('grid', { name: 'Bàn cờ vua 8 nhân 8' })
  const box = (await grid.boundingBox())!
  const viewport = page.viewportSize()!
  expect(box.width).toBeGreaterThan(viewport.width <= 900 && viewport.height < 600 ? 140 : 280)
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)
  expect(box.x).toBeGreaterThanOrEqual(12)
  expect(box.y).toBeGreaterThanOrEqual(12)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 12)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 12)
  await expect(grid.getByRole('button')).toHaveCount(64)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0)
  const ornament = await grid.evaluate(element => {
    const frame = getComputedStyle(element.parentElement!, '::after')
    return { top: parseFloat(frame.top), right: parseFloat(frame.right), bottom: parseFloat(frame.bottom), left: parseFloat(frame.left) }
  })
  expect(box.x + ornament.left).toBeGreaterThanOrEqual(0)
  expect(box.y + ornament.top).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width - ornament.right).toBeLessThanOrEqual(viewport.width)
  expect(box.y + box.height - ornament.bottom).toBeLessThanOrEqual(viewport.height)
  if (viewport.width > 900) {
    const cards = page.locator('.arena-players .player-tile')
    const left = (await cards.first().boundingBox())!, right = (await cards.last().boundingBox())!
    expect(box.x - left.x - left.width).toBeLessThanOrEqual(48)
    expect(right.x - box.x - box.width).toBeLessThanOrEqual(48)
    expect(box.x - left.x - left.width).toBeGreaterThanOrEqual(24)
    expect(right.x - box.x - box.width).toBeGreaterThanOrEqual(24)
    expect(Math.abs(left.height - right.height)).toBeLessThan(1)
    expect(Math.abs(left.y - right.y)).toBeLessThan(1)
    for (const selector of ['.person-name > strong', '.player-clock-row', '.captured-rail']) {
      const a = (await cards.first().locator(selector).boundingBox())!, b = (await cards.last().locator(selector).boundingBox())!
      expect(Math.abs(a.y - b.y), selector).toBeLessThan(1)
    }
  }
  await expect(page.locator('.arena-players').getByRole('button', { name: /Đề nghị hòa|Đầu hàng/ })).toHaveCount(0)
  return box
}

async function expectOpponentMenu(page: Page) {
  const menu = page.locator('.arena-players .player-tile:not(.is-self) > .row-menu')
  await menu.locator('summary').click()
  for (const button of await menu.getByRole('button').all()) {
    await expect(button).toBeVisible()
    expect(await button.evaluate(element => {
      const box = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) &&
        box.x >= 0 && box.right <= innerWidth && box.y >= 0 && box.bottom <= innerHeight
    })).toBe(true)
  }
  await page.screenshot({ path: `artifacts/chess-opponent-menu-${page.viewportSize()!.width}.png` })
  await menu.getByRole('button', { name: 'Tắt chat', exact: true }).click()
  await expect(menu.getByRole('button', { name: 'Mở chat', exact: true })).toBeVisible()
  await menu.getByRole('button', { name: 'Mở chat', exact: true }).click()
  await expect(menu.getByRole('button', { name: 'Tắt chat', exact: true })).toBeVisible()
  await menu.locator('summary').press('Escape')
  await expect(menu).not.toHaveAttribute('open')
}

async function equipSakura(page: Page) {
  await page.route('**/api/cosmetics/inventory', route => route.fulfill({ json: { balance: 0, items: [], equipped: {
    BOARD: { id: 'board', category: 'BOARD', theme: { preset: 'sakura', boardLight: '#e8dbe5', boardDark: '#716279', backgroundImage: '/skins/sakura-night.png', boardTexture: '/skins/sakura-board-texture.png' } },
    BOARD_FRAME: { id: 'frame', category: 'BOARD_FRAME', theme: { frame: '#49394d', frameImage: '/skins/sakura-board-frame.png' } },
    PLAYER_FRAME: { id: 'player', category: 'PLAYER_FRAME', theme: { frameImage: '/skins/sakura-player-frame.png' } }
  } } }))
}

test('large default board and framed fullscreen fit every square; collapsed chat previews expire and can be opened', async ({ page, browser }) => {
  test.setTimeout(90000)
  const context = await browser.newContext(), opponent = await context.newPage()
  const suffix = Date.now().toString(36)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    const registered = await page.request.post('/api/auth/register', { data: {
      username: 'layout' + suffix, email: `layout${suffix}@example.test`, displayName: 'Người chơi kiểm tra', password: 'Layout-test-password-42'
    } })
    expect(registered.ok()).toBe(true)
    await equipSakura(page)
    await page.setViewportSize({ width: 1366, height: 768 })
    const code = await createRoom(page, 'Cờ vua', 'An', 'Kiểm tra bố cục ' + suffix)
    await joinRoom(opponent, code, 'Bình')
    await placeXu(page); await placeXu(opponent)
    await page.getByRole('button', { name: /^Bắt đầu cờ vua/ }).click()
    await expect(page.locator('.game-start-effect')).toHaveCount(0)
    await expect(page.locator('.arena-players .is-self .person-name > strong')).toHaveText('layout' + suffix)
    const normal = await expectBoardFits(page)
    const geometry = await page.locator('.room-workspace').evaluate(element => {
      const stage = element.querySelector('.room-stage')!, panel = element.querySelector('.chess-section')!
      return { root: element.parentElement?.className, width: element.getBoundingClientRect().width,
        board: getComputedStyle(element).getPropertyValue('--room-board-size'), card: getComputedStyle(element).getPropertyValue('--arena-card-width'),
        stage: { width: stage.getBoundingClientRect().width, height: stage.getBoundingClientRect().height, container: getComputedStyle(stage).containerType },
        panel: { width: panel.getBoundingClientRect().width, height: panel.getBoundingClientRect().height, padding: getComputedStyle(panel).padding } }
    })
    expect(normal.width, JSON.stringify(geometry)).toBeGreaterThan(600)
    expect((await page.locator('.arena-players .is-self').boundingBox())!.width).toBeGreaterThanOrEqual(190)
    await expect(page.locator('.room-sidebar').getByRole('button', { name: 'Đề nghị hòa', exact: true })).toBeVisible()
    await expectOpponentMenu(page)
    await page.screenshot({ path: 'artifacts/chess-large-default-framed.png', fullPage: true })
    for (const size of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 1536, height: 864 }, { width: 375, height: 812 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size)
      await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click()
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
      await expectBoardFits(page)
      await expect(page.getByRole('button', { name: 'Đầu hàng', exact: true })).toBeVisible()
      const dock = page.locator('.fullscreen-chat-actions')
      const resign = dock.getByRole('button', { name: 'Đầu hàng', exact: true })
      const resignBox = (await resign.boundingBox())!, chatBox = (await dock.getByRole('button', { name: 'Mở chat phòng', exact: true }).boundingBox())!
      expect(chatBox.x - resignBox.x - resignBox.width).toBeLessThanOrEqual(12)
      expect(Math.abs(chatBox.y - resignBox.y)).toBeLessThan(1)
      await expect(resign.locator('svg')).toBeVisible()
      await expect(resign.locator('span')).toHaveClass('sr-only')
      if (size.width === 1366 || size.width === 375) await expectOpponentMenu(page)
      await page.screenshot({ path: `artifacts/chess-fullscreen-frame-${size.width}.png`, fullPage: true })
      await page.getByRole('button', { name: 'Thoát toàn màn hình', exact: true }).click()
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)
      await expect(page.getByRole('button', { name: 'Thoát toàn màn hình', exact: true })).toHaveCount(0)
    }
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click()
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
    await page.locator('.fullscreen-chat-actions').getByRole('button', { name: 'Đầu hàng', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('Bạn muốn đầu hàng ván này?')
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
    expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
    await expect(page.getByRole('region', { name: 'Chat phòng toàn màn hình' })).toHaveCount(0)
    const chat = opponent.locator('.room-sidebar')
    await chat.getByLabel('Nội dung tin nhắn').fill('Tin nhắn xuất hiện trong vài giây')
    await chat.getByRole('button', { name: 'Gửi', exact: true }).click()
    await expect(page.locator('.fullscreen-chat-preview')).toContainText('Tin nhắn xuất hiện trong vài giây')
    await page.screenshot({ path: 'artifacts/chess-fullscreen-chat-preview.png', fullPage: true })
    await expect(page.locator('.fullscreen-chat-preview')).toHaveCount(0, { timeout: 6000 })
    await page.getByRole('button', { name: 'Mở chat phòng', exact: true }).click()
    const panel = page.getByRole('region', { name: 'Chat phòng toàn màn hình' })
    await expect(panel).toContainText('Tin nhắn xuất hiện trong vài giây')
    await panel.getByLabel('Nội dung tin nhắn').fill('Trả lời từ toàn màn hình')
    await panel.getByRole('button', { name: 'Gửi', exact: true }).click()
    await expect(chat).toContainText('Trả lời từ toàn màn hình')
    await panel.getByLabel('Nội dung tin nhắn').press('Escape')
    await expect(panel).toHaveCount(0)
    expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)
    await page.setViewportSize({ width: 1366, height: 768 })
    expect((await expectBoardFits(page)).width).toBeGreaterThan(600)
    await page.locator('.room-sidebar').getByRole('button', { name: 'Đề nghị hòa', exact: true }).click()
    await expect(opponent.getByRole('button', { name: 'Chấp nhận hòa', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click()
    await opponent.getByRole('button', { name: 'Chấp nhận hòa', exact: true }).click()
    await expect(page.locator('.match-result.draw')).toBeVisible()
    await expect(page.locator('.fullscreen-chat-actions').getByRole('button', { name: 'Đầu hàng', exact: true })).toHaveCount(0)
    expect(errors).toEqual([])
  } finally { await context.close() }
})

test('player cards stay aligned when only the opponent has a rank; names and rank labels use one line', async ({ page }) => {
  await page.request.post('/api/auth/register', { data: {
    username: 'cards' + Date.now().toString(36), email: `cards${Date.now()}@example.test`, displayName: 'Người kiểm tra card', password: 'Layout-test-password-42'
  } })
  await equipSakura(page)
  await page.setViewportSize({ width: 1366, height: 768 })
  await createRoom(page, 'Cờ vua', 'Tên chơi dài để kiểm tra', 'Card cân đối')
  await choose(page, 'Elo bot luyện tập (500–3000)', '500 Elo')
  await page.getByRole('button', { name: /Thêm bot/ }).click()
  await page.getByRole('button', { name: /^Bắt đầu cờ vua/ }).click()
  await expect(page.getByRole('grid')).toBeVisible()
  await expect(page.locator('.game-start-effect')).toHaveCount(0)
  const rank = page.locator('.arena-players .player-tile:not(.is-self) .rank-badge strong')
  await expect(rank).toHaveText('Đồng')
  for (const fullscreen of [false, true]) {
    if (fullscreen) {
      await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click()
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
    }
    await expectBoardFits(page)
    for (const label of await page.locator('.arena-players .person-name > strong, .arena-players .rank-badge strong').all()) {
      expect(await label.evaluate(element => {
        const style = getComputedStyle(element)
        return style.whiteSpace === 'nowrap' && element.getBoundingClientRect().height <= parseFloat(style.lineHeight) + 1
      })).toBe(true)
    }
    const captured = (await page.locator('.arena-players .is-self .captured-rail').boundingBox())!
    const clock = (await page.locator('.arena-players .is-self .player-clock-row').boundingBox())!
    expect(captured.y - clock.y - clock.height).toBeLessThan(70)
    await page.screenshot({ path: `artifacts/chess-aligned-ranked-card-${fullscreen ? 'fullscreen' : 'default'}.png` })
  }
})
