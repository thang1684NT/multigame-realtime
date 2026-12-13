import { expect, type Page } from '@playwright/test'
export async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
export async function createRoom(page: Page, game: string, nickname: string, title: string) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Chọn một ván. Bật cuộc vui.' })).toBeVisible()
  await expect(page.locator('.connection-banner')).toHaveCount(0)
  await page.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  const nick = page.getByLabel('Tên chơi của bạn')
  if (await nick.count()) await nick.fill(nickname)
  await choose(page, 'Trò chơi', game)
  await page.getByLabel('Tên phòng', { exact: true }).fill(title)
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  const code = page.getByTestId('active-room-code')
  await expect(code).toBeVisible()
  return code.innerText()
}
/** Escrows this player's Xu in a casual PvP room (both players must do it before start). */
export async function placeXu(page: Page) {
  await page.getByRole('button', { name: /^Đặt [\d.]/ }).click()
}
export async function joinRoom(page: Page, code: string, nickname: string) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Chọn một ván. Bật cuộc vui.' })).toBeVisible()
  await expect(page.locator('.connection-banner')).toHaveCount(0)
  await page.getByRole('button', { name: 'Nhập mã', exact: true }).click()
  await page.getByLabel('Tên chơi của bạn').fill(nickname)
  await page.getByLabel('Mã phòng', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Vào phòng', exact: true }).click()
  await expect(page.getByTestId('active-room-code')).toHaveText(code)
}
