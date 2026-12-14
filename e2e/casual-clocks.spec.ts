import { expect, test, type Page } from '@playwright/test'
import { choose } from './helpers'

async function selectClock(page: Page, name: string) {
  const radio = page.getByRole('radio', { name, exact: true })
  await radio.click()
  await expect(radio).toBeChecked()
}

for (const game of ['chess', 'xiangqi']) {
  test(`${game}: Vietnamese casual presets, custom turn limits and room settings at 375px`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    // The app has no favicon; its browser request is unrelated to JavaScript errors.
    page.on('console', message => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()) })
    await page.goto(`/games/${game}`)
    await expect(page.getByRole('button', { name: 'Chơi ngay', exact: true })).toBeEnabled()
    await expect(page.getByRole('radio', { name: 'Cờ nhanh 20+0' })).toBeChecked()
    await expect(page.getByRole('spinbutton')).toHaveCount(0)
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 })
      for (const theme of ['dark', 'light']) {
        await page.evaluate(value => { document.documentElement.dataset.theme = value }, theme)
        for (const name of ['Siêu chớp 2+1', 'Cờ chớp 5+2', 'Cờ nhanh 20+0', 'Cờ tiêu chuẩn 60+30', 'Tùy chỉnh'])
          await expect(page.getByRole('radio', { name, exact: true })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
        await page.screenshot({ path: `artifacts/${game}-casual-clocks-${width}-${theme}.png`, fullPage: true })
      }
    }
    await selectClock(page, 'Cờ tiêu chuẩn 60+30')
    await page.getByRole('button', { name: 'Chơi ngay', exact: true }).click()
    const queue = page.getByRole('dialog', { name: 'Đang tìm đối thủ' })
    await expect(queue).toContainText('60+30')
    await expect(queue).not.toContainText('giây/nước')
    await queue.getByRole('button', { name: 'Hủy tìm trận' }).click()
    await selectClock(page, 'Tùy chỉnh')
    await expect(page.getByRole('spinbutton', { name: 'Giới hạn mỗi nước (giây, 0 = tắt)' })).toHaveValue('0')
    await page.getByRole('spinbutton', { name: 'Phút mỗi bên' }).fill('90')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await selectClock(page, 'Cờ nhanh 20+0')
    await expect(page.getByRole('spinbutton')).toHaveCount(0)
    await page.getByRole('button', { name: 'Chơi ngay', exact: true }).click()
    await expect(queue).toContainText('20+0')
    await expect(queue).toContainText('60 giây/nước')
    await queue.getByRole('button', { name: 'Hủy tìm trận' }).click()

    await selectClock(page, 'Cờ tiêu chuẩn 60+30')
    await page.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    const create = page.getByRole('dialog', { name: 'Tạo phòng cùng bạn' })
    const nickname = create.getByLabel('Tên chơi của bạn')
    if (await nickname.count()) await nickname.fill('Kỳ thủ đồng hồ')
    await create.getByLabel('Tên phòng', { exact: true }).fill('Đồng hồ tiêu chuẩn')
    await expect(create.getByRole('combobox', { name: 'Thể thức', exact: true })).toContainText('Cờ tiêu chuẩn · 60+30')
    await expect(create.getByRole('spinbutton')).toHaveCount(0)
    await create.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    await expect(page.getByTestId('active-room-code')).toBeVisible()
    await page.getByRole('button', { name: 'Cài đặt phòng', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Cài đặt phòng' })
    await expect(settings.getByRole('combobox', { name: 'Thể thức', exact: true })).toContainText('Cờ tiêu chuẩn · 60+30')
    await expect(settings.getByLabel('Thời gian mỗi lượt', { exact: true })).toHaveCount(0)
    await choose(page, 'Thể thức', 'Cờ chớp · 5+2')
    await settings.getByRole('button', { name: 'Lưu cấu hình' }).click()
    await expect(page.getByText('Đã lưu cấu hình phòng.', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Cài đặt phòng', exact: true }).click()
    await expect(settings.getByRole('combobox', { name: 'Thể thức', exact: true })).toContainText('Cờ chớp · 5+2')
    await choose(page, 'Trò chơi', 'Caro')
    await expect(settings.getByRole('combobox', { name: 'Thời gian mỗi lượt', exact: true })).toContainText('30 giây')
    await settings.getByRole('button', { name: 'Lưu cấu hình' }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Cài đặt phòng', exact: true }).click()
    await expect(settings.getByRole('combobox', { name: 'Trò chơi', exact: true })).toContainText('Caro')
    await expect(settings.getByRole('combobox', { name: 'Thời gian mỗi lượt', exact: true })).toContainText('30 giây')
    await choose(page, 'Trò chơi', game === 'chess' ? 'Cờ vua' : 'Cờ tướng')
    await expect(settings.getByRole('combobox', { name: 'Thể thức', exact: true })).toContainText('Cờ nhanh · 20+0 · 60 giây/nước')
    await settings.getByRole('button', { name: 'Lưu cấu hình' }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Cài đặt phòng', exact: true }).click()
    await expect(settings.getByRole('combobox', { name: 'Thể thức', exact: true })).toContainText('Cờ nhanh · 20+0 · 60 giây/nước')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    expect(errors).toEqual([])
  })

  for (const preset of [
    { name: 'Cờ nhanh 20+0', limited: true, time: /(?:20:00|19:\d{2})/ },
    { name: 'Siêu chớp 2+1', limited: false, time: /(?:2:0[01]|1:\d{2})/ }
  ]) {
    test(`${game}: AI preserves ${preset.name} through moves and reload`, async ({ page }) => {
      test.setTimeout(60000)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()) })
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`/games/${game}`)
      await expect(page.getByRole('button', { name: 'Đấu AI', exact: true })).toBeEnabled()
      await selectClock(page, preset.name)
      await page.getByRole('button', { name: 'Đấu AI', exact: true }).click()
      await expect(page).toHaveURL(/\/rooms\/[A-Z0-9]+$/)
      if (game === 'chess') {
        await expect(page.getByRole('button', { name: 'e2 P', exact: true })).toBeEnabled({ timeout: 15000 })
        await page.getByRole('button', { name: 'e2 P', exact: true }).click()
        await page.getByRole('button', { name: 'e4', exact: true }).click()
        await expect(page.getByRole('button', { name: 'd2 P', exact: true })).toBeEnabled({ timeout: 15000 })
      } else {
        const board = page.getByRole('grid', { name: 'Bàn cờ tướng 9 cột 10 hàng' })
        const side = await page.locator('.xq-seat-self .xq-player').getAttribute('data-side')
        const from = side === 'r' ? 'a3' : 'a6', to = side === 'r' ? 'a4' : 'a5', next = side === 'r' ? 'c3' : 'c6'
        await expect(board.getByRole('gridcell', { name: new RegExp('^' + from + ' ') })).toBeEnabled({ timeout: 15000 })
        await board.getByRole('gridcell', { name: new RegExp('^' + from + ' ') }).click()
        await board.getByRole('gridcell', { name: to + ' trống', exact: true }).click()
        await expect(board.getByRole('gridcell', { name: new RegExp('^' + next + ' ') })).toBeEnabled({ timeout: 15000 })
      }
      const clocks = page.locator(game === 'chess' ? '.player-total-time' : '.xq-player-clock > strong')
      const turnTimers = page.locator(game === 'chess' ? '.player-turn-time' : '.xq-player-clock [role="timer"]')
      await expect(clocks).toHaveCount(2)
      await expect(clocks.first()).toContainText(preset.time)
      await expect(turnTimers).toHaveCount(preset.limited ? 1 : 0)
      await page.reload()
      await expect(clocks).toHaveCount(2)
      await expect(clocks.first()).toContainText(preset.time)
      await expect(turnTimers).toHaveCount(preset.limited ? 1 : 0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
      await page.getByRole('button', { name: 'Đầu hàng', exact: true }).click()
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Bạn đã thua ván này', exact: true })).toBeVisible()
      await expect(page.locator('.ranked-rating-result, .result-rating')).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }
}
