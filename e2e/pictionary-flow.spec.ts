import { expect, test } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'

test('three players draw, guess privately, reload and complete Pictionary rounds', async ({
  page,
  browser
}) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
  const [second, third] = await Promise.all(contexts.map((context) => context.newPage()))
  try {
    const code = await createRoom(page, 'Vẽ đoán chữ', 'Pi Drawer', 'Pictionary browser check')
    for (const [index, guest] of [second, third].entries())
      await joinRoom(guest, code, 'Pi Guesser ' + index)
    await expect(page.getByRole('list', { name: 'Danh sách thành viên' })).toContainText(
      'Pi Guesser 1'
    )
    await page.getByRole('button', { name: /^Bắt đầu vẽ đoán chữ/ }).click()
    const badge = page.getByTestId('secret-word-badge')
    await expect(badge).toBeVisible()
    const secret = (await badge.innerText()).replace('Từ khóa của bạn:', '').trim()
    await expect(second.getByTestId('secret-word-badge')).toHaveCount(0)
    await second.reload()
    await expect(second.getByRole('heading', { name: 'Vẽ đoán chữ · Vòng 1/3' })).toBeVisible()
    await expect(second.getByTestId('secret-word-badge')).toHaveCount(0)
    const canvas = second.getByLabel('Bảng vẽ Pictionary')
    const before = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    const bounds = await page.getByLabel('Bảng vẽ Pictionary').boundingBox()
    if (!bounds) throw new Error('Canvas not visible')
    await page.mouse.move(bounds.x + bounds.width * 0.3, bounds.y + bounds.height * 0.3)
    await page.mouse.down()
    await page.mouse.move(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.6, {
      steps: 8
    })
    await page.mouse.up()
    await expect
      .poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL()))
      .not.toBe(before)
    await second.getByLabel('Đoán từ khóa').fill(secret)
    await second.getByRole('button', { name: 'Đoán', exact: true }).click()
    await expect(second.getByLabel('Đoán từ khóa')).toBeDisabled()
    await expect(third.getByRole('log')).toContainText('đã đoán đúng')
    await expect(third.getByRole('log')).not.toContainText(secret)
    for (const round of [2, 3]) {
      await page.getByRole('button', { name: 'Kết thúc vòng', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: `Vẽ đoán chữ · Vòng ${round}/3` })
      ).toBeVisible()
    }
    await page.getByRole('button', { name: 'Kết thúc vòng', exact: true }).click()
    await expect(page.getByText('Đã kết thúc ván!', { exact: true })).toBeVisible()
    for (const guest of [page, second, third])
      await guest
        .locator('.match-result')
        .getByRole('button', { name: 'Sẵn sàng chơi lại', exact: true })
        .click()
    await expect(page.getByRole('heading', { name: 'Vẽ đoán chữ · Vòng 1/3' })).toBeVisible()
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})
