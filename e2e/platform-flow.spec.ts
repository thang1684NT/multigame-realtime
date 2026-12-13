import { expect, test } from '@playwright/test'
import { createRoom, joinRoom, placeXu } from './helpers'

test('native account, chess checkmate, reload recovery and match history', async ({
  page,
  browser
}) => {
  test.setTimeout(60000)
  const suffix = Date.now().toString(36)
  await page.goto('/register')
  await page.getByLabel('Username', { exact: true }).fill('alpha' + suffix)
  await page.getByLabel('Email', { exact: true }).fill('alpha' + suffix + '@example.test')
  await page.getByLabel('Tên hiển thị', { exact: true }).fill('Alpha ' + suffix)
  await page
    .getByLabel('Mật khẩu (ít nhất 10 ký tự)', { exact: true })
    .fill('Browser-test-password-42')
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  await expect(page).toHaveURL('/')
  const code = await createRoom(page, 'Cờ vua', 'Alpha ' + suffix, 'Chess ' + suffix)
  const context = await browser.newContext(),
    second = await context.newPage()
  try {
    await joinRoom(second, code, 'Beta')
    await expect(page.getByRole('list', { name: 'Danh sách thành viên' })).toContainText('Beta')
    await placeXu(page); await placeXu(second)
    await page.getByRole('button', { name: /^Bắt đầu cờ vua/ }).click()
    await expect(page.getByRole('grid', { name: 'Bàn cờ vua 8 nhân 8' })).toBeVisible()
    await page.getByRole('button', { name: 'f2 P', exact: true }).click()
    await page.getByRole('button', { name: 'f3', exact: true }).click()
    await expect(second.getByRole('button', { name: 'f3 P', exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('active-room-code')).toHaveText(code)
    await expect(page.getByRole('button', { name: 'f3 P', exact: true })).toBeVisible()
    await second.getByRole('button', { name: 'e7 p', exact: true }).click()
    await second.getByRole('button', { name: 'e5', exact: true }).click()
    await expect(page.getByRole('button', { name: 'e5 p', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'g2 P', exact: true }).click()
    await page.getByRole('button', { name: 'g4', exact: true }).click()
    await expect(second.getByRole('button', { name: 'g4 P', exact: true })).toBeVisible()
    await second.getByRole('button', { name: 'd8 q', exact: true }).click()
    await second.getByRole('button', { name: 'h4', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Bạn đã thua ván này', exact: true })).toBeVisible()
    await page.goto('/history')
    await page.getByRole('button', { name: 'Xem lại', exact: true }).first().click()
    await expect(page.getByRole('button', { name: 'Tải PGN', exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})
