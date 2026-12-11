import { expect, test } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'
test('room templates CRUD, synchronized Caro, result effects and automatic two-player rematch', async ({
  page,
  browser
}) => {
  test.setTimeout(60000)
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
    await page.getByRole('button', { name: /^Bắt đầu caro/ }).click()
    await expect(second.getByRole('grid', { name: 'Bàn cờ Caro 15 nhân 15' })).toBeVisible()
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
      second.getByRole('heading', { name: 'Hẹn gỡ ván sau!', exact: true })
    ).toBeVisible()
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
    await expect(second.getByRole('button', { name: 'Ô hàng 1 cột 1', exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})
