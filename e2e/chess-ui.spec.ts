import { expect, test } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'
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
    await page.getByRole('button', { name: /^Bắt đầu cờ vua/ }).click()
    const board = page.getByRole('grid', { name: 'Bàn cờ vua 8 nhân 8' })
    await expect(board).toBeVisible()
    expect((await board.boundingBox())!.width).toBeGreaterThan(580)
    await expect(page.locator('.chess-cell small')).toHaveCount(0)
    await expect(page.locator('.chess-arena .arena-players')).toHaveCount(0)
    await expect(
      page.locator('.room-sidebar').getByRole('button', { name: 'Đề nghị hòa', exact: true })
    ).toBeVisible()
    const socketIdentity = () => page.evaluate(async () => {
      const modulePath = '/src/stores/app.store.ts'
      const { useAppStore } = await import(modulePath)
      return useAppStore.getState().socket?.id
    })
    const originalSocket = await socketIdentity()
    await page.getByRole('link', { name: 'Sảnh chơi', exact: true }).click()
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
    expect(whiteCaptures!.x).toBeGreaterThanOrEqual(boardBounds.x + boardBounds.width)
    expect(blackCaptures!.x + blackCaptures!.width).toBeLessThanOrEqual(boardBounds.x)
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await mkdir('docs/ui/qa', { recursive: true })
    await page.screenshot({ path: 'docs/ui/qa/chess-large-dark-1366.png' })
    await page.getByRole('button', { name: 'Chuyển sang giao diện sáng' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.screenshot({ path: 'docs/ui/qa/chess-large-light-1366.png', animations: 'disabled' })
    await page.setViewportSize({ width: 375, height: 812 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await page.screenshot({ path: 'docs/ui/qa/chess-large-light-375.png', fullPage: true })
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})
