import { expect, test } from '@playwright/test'
import { createRoom, joinRoom, placeXu } from './helpers'
import { mkdir } from 'node:fs/promises'

test('large chess board, capture history, check effects and sidebar controls', async ({
  page,
  browser
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } }),
    second = await context.newPage(),
    errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    const code = await createRoom(page, 'Cờ vua', 'Chess White', 'Chess visual QA')
    await joinRoom(second, code, 'Chess Black')
    await placeXu(page); await placeXu(second)
    await page.getByRole('button', { name: /^Bắt đầu cờ vua/ }).click()
    await expect(page.locator('.game-start-effect strong')).toHaveText('3')
    await expect(page.locator('.game-start-effect strong')).toHaveText('2')
    await expect(page.locator('.game-start-effect strong')).toHaveText('1')
    await expect(page.locator('.game-start-effect strong')).toHaveText('CHIẾN THÔI!')
    await expect(page.locator('.game-start-effect')).toHaveCount(0)
    const board = page.getByRole('grid', { name: 'Bàn cờ vua 8 nhân 8' })
    await expect(board).toBeVisible()
    expect((await board.boundingBox())!.width).toBeGreaterThan(580)
    await expect(page.locator('.chess-cell small')).toHaveCount(0)
    await expect(page.locator('.chess-arena .arena-players .player-tile')).toHaveCount(2)
    await expect(page.getByLabel('Bảng tỉ số trận đấu')).toContainText('0 ván đã đấu')
    await expect(
      page.locator('.room-sidebar').getByRole('button', { name: 'Đề nghị hòa', exact: true })
    ).toBeVisible()
    const socketIdentity = () => page.evaluate(async () => {
      const modulePath = '/src/stores/app.store.ts'
      const { useAppStore } = await import(modulePath)
      return useAppStore.getState().socket?.id
    })
    const originalSocket = await socketIdentity()
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
    await expect(page.locator('.resume-banner')).toBeVisible()
    await page.locator('.resume-banner').click()
    await expect(page.getByTestId('active-room-code')).toHaveText(code)
    expect(await socketIdentity()).toBe(originalSocket)
    const move = async (actor: typeof page, from: string, to: string, piece: string) => {
      await actor.getByRole('button', { name: from + ' ' + piece, exact: true }).click()
      await actor.getByRole('button', { name: to, exact: true }).click()
      await expect(page.getByRole('button', { name: to + ' ' + piece, exact: true })).toBeVisible()
      await expect(
        second.getByRole('button', { name: to + ' ' + piece, exact: true })
      ).toBeVisible()
    }
    await move(page, 'e2', 'e4', 'P')
    await move(second, 'd7', 'd5', 'p')
    await page.getByRole('button', { name: 'e4 P', exact: true }).click()
    await page.getByRole('button', { name: 'd5 p', exact: true }).click()
    await expect(second.getByRole('button', { name: 'd5 P', exact: true })).toBeVisible()
    await expect(
      page.getByLabel('Quân Chess White đã ăn', { exact: true }).getByLabel('Tốt', { exact: true })
    ).toHaveCount(1)
    await second.getByRole('button', { name: 'd8 q', exact: true }).click()
    await second.getByRole('button', { name: 'd5 P', exact: true }).click()
    await expect(page.getByRole('button', { name: 'd5 q', exact: true })).toBeVisible()
    await expect(
      page.getByLabel('Quân Chess Black đã ăn', { exact: true }).getByLabel('Tốt', { exact: true })
    ).toHaveCount(1)
    await expect(page.locator('.capture-burst')).toBeVisible()
    await move(page, 'b1', 'c3', 'N')
    await move(second, 'd5', 'e5', 'q')
    await expect(page.getByRole('button', { name: 'e1 K', exact: true })).toHaveClass(
      /king-in-check/
    )
    await expect(page.locator('.chess-check-notice')).toContainText('Chiếu tướng!')
    const whiteCaptures = await page.getByLabel('Quân Chess White đã ăn', { exact: true }).boundingBox()
    const blackCaptures = await page.getByLabel('Quân Chess Black đã ăn', { exact: true }).boundingBox()
    const boardBounds = (await board.boundingBox())!
    expect(whiteCaptures!.x + whiteCaptures!.width).toBeLessThanOrEqual(boardBounds.x)
    expect(blackCaptures!.x).toBeGreaterThanOrEqual(boardBounds.x + boardBounds.width)
    const whiteCard = await page.locator('.arena-players .player-tile').first().boundingBox()
    const blackCard = await page.locator('.arena-players .player-tile').last().boundingBox()
    expect(whiteCard!.x + whiteCard!.width).toBeLessThan(boardBounds.x)
    expect(blackCard!.x).toBeGreaterThan(boardBounds.x + boardBounds.width)
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await mkdir('docs/ui/qa', { recursive: true })
    await page.screenshot({ path: 'docs/ui/qa/chess-arena-dark-1366.png' })
    await page.getByRole('button', { name: 'Chuyển sang giao diện sáng' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.screenshot({ path: 'docs/ui/qa/chess-arena-light-1366.png', animations: 'disabled' })
    await page.setViewportSize({ width: 375, height: 812 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await page.screenshot({ path: 'docs/ui/qa/chess-arena-light-375.png', fullPage: true })
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.getByRole('button', { name: 'Đầu hàng', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click()
    await expect(page.locator('.match-result.lost')).toBeVisible()
    await expect(second.locator('.match-result.won')).toBeVisible()
    await expect(page.locator('.scoreboard-score')).toContainText('Chess Black')
    await expect(page.locator('.scoreboard-score strong').last()).toHaveText('1')
    await page.screenshot({ path: 'docs/ui/qa/chess-defeat-1366.png', animations: 'disabled' })
    await placeXu(page); await placeXu(second)
    await page.locator('.match-result').getByRole('button', { name: 'Sẵn sàng chơi lại', exact: true }).click()
    await second.locator('.match-result').getByRole('button', { name: 'Sẵn sàng chơi lại', exact: true }).click()
    await expect(page.locator('.match-result')).toHaveCount(0)
    await expect(page.locator('.game-start-effect')).toBeVisible()
    await expect(page.locator('.scoreboard-score strong').last()).toHaveText('1')
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('low turn time warns and forfeits once the authoritative deadline expires', async ({ page, browser }) => {
  test.setTimeout(60000)
  const context = await browser.newContext(), second = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    const code = await createRoom(page, 'Cờ vua', 'An timer', 'Turn timer QA')
    await joinRoom(second, code, 'Bình timer')
    await page.evaluate(async code => {
      const modulePath = '/src/stores/app.store.ts'
      const { useAppStore } = await import(modulePath)
      const result = await useAppStore.getState().socket!.timeout(10000).emitWithAck('room:configure', {
        code, game: 'CHESS', settings: { timeSeconds: -1, turnSeconds: 10 }
      })
      if (!result.ok) throw new Error(result.error)
    }, code)
    await placeXu(page); await placeXu(second)
    await page.getByRole('button', { name: /^Bắt đầu cờ vua/ }).click()
    await expect(page.locator('.game-start-effect')).toHaveCount(0, { timeout: 6000 })
    await expect(page.locator('.player-tile.is-self .time-warning')).toContainText('Hết giờ xử thua', { timeout: 10000 })
    await expect(page.locator('.match-result.lost')).toBeVisible({ timeout: 10000 })
    await expect(second.locator('.match-result.won')).toBeVisible()
    await expect(page.locator('.turn-skipped-notice')).toHaveCount(0)
    await expect(page.getByRole('grid', { name: 'Bàn cờ vua 8 nhân 8' }).locator('button:enabled')).toHaveCount(0)
    await page.reload()
    await expect(page.locator('.match-result.lost')).toBeVisible()
    await expect(page.getByRole('button', { name: 'e2 P', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  } finally { await context.close() }
})
